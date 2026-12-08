"use client";
/**
 * Renders "Play route" as a video, frame by frame: a hidden MapLibre map (TomTom tiles) is moved to the camera of
 * the same pure timeline the live player uses (lib/route-playback.ts), the frame waits until every tile is loaded
 * and drawn, then the map canvas, the drawn route, the moving icon, the city card and the poster on top are
 * composited into an offscreen canvas and encoded with an exact timestamp (lib/video/encode.ts).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Map as MapLibreMap, type ExpressionSpecification, type MapOptions } from "maplibre-gl";
import type { GeometryCollection, Topology } from "topojson-specification";
import { countryCollection } from "@/lib/globe-map";
import type { MapStatus } from "@/lib/map-status";
import { buildPlayback, drawnLines, frameAt, type Frame, type Playback } from "@/lib/route-playback";
import { FILL_OPACITY } from "@/lib/status-palette";
import { transportMeta } from "@/lib/transport";
import type { TripLeg } from "@/lib/trip-legs";
import { abortError, encodeVideo, type EncodedVideo, type EncodeProgress } from "@/lib/video/encode";
import { ensureWorker, STYLE_OPTIONS, styleFor, transformRequest } from "./maplibre";
import { iconRotation } from "./route-player";

export type VideoShape = "9:16" | "1:1" | "16:9";
export const VIDEO_SHAPES: Record<VideoShape, { label: string; width: number; height: number }> = {
  "9:16": { label: "Story", width: 1080, height: 1920 },
  "1:1": { label: "Square", width: 1080, height: 1080 },
  "16:9": { label: "Landscape", width: 1920, height: 1080 },
};
export const VIDEO_LENGTHS = [10, 15, 30] as const;
export type VideoResolution = 720 | 1080;

/** Pixel size: the shorter side is the resolution (720p → 720 × 1280 for a story). */
export function videoSize(shape: VideoShape, res: VideoResolution) {
  const base = VIDEO_SHAPES[shape];
  const k = res / Math.min(base.width, base.height);
  // Encoders want even sizes.
  const even = (n: number) => Math.round(n / 2) * 2;
  return { width: even(base.width * k), height: even(base.height * k), scale: k };
}

type Rect = { x: number; y: number; w: number; h: number; r: number };

export type RecordOptions = {
  legs: TripLeg[];
  states: Record<string, MapStatus>;
  shown: Record<MapStatus, boolean>;
  colors: Record<MapStatus, string> & { accent: string; ink: string; surface: string; muted: string };
  theme: "light" | "dark";
  size: { width: number; height: number };
  /** Where the map goes on the frame, in output pixels. */
  mapRect: Rect;
  background: string;
  /** The poster with a hole where the map is, at the output size. */
  chrome: HTMLImageElement;
  fonts: { display: string; body: string };
  seconds: number;
  onProgress: (p: { phase: "tiles"; fraction: number } | ({ phase: "rendering" } & EncodeProgress)) => void;
  signal: AbortSignal;
};

function waitForLoad(map: MapLibreMap, timeout: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      clearTimeout(timer);
      map.off("load", done);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      map.off("load", done);
      done();
    }, timeout);
    map.once("load", done);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Resolves on the map's next "idle" or "data" event, or after `ms`, whichever comes first. */
function nextMapEvent(map: MapLibreMap, ms: number) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      map.off("idle", done);
      map.off("data", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    map.on("idle", done);
    map.on("data", done);
  });
}

/** Per-frame wait for tiles, then one retry, before a frame is used as it is. */
const FRAME_TIMEOUT_MS = 3000;
const FRAME_RETRIES = 1;

/**
 * Draws the map for its current camera and resolves once every tile and the style are loaded and drawn: the same
 * state as MapLibre's "idle". The map is redrawn synchronously here instead of waiting for its own render loop,
 * which the browser pauses in background tabs. Returns false when a frame gave up waiting.
 */
async function mapFrameReady(map: MapLibreMap, signal: AbortSignal): Promise<boolean> {
  for (let attempt = 0; attempt <= FRAME_RETRIES; attempt++) {
    const start = performance.now();
    // The first redraw asks for the tiles the new camera needs.
    map.redraw();
    while (performance.now() - start < FRAME_TIMEOUT_MS) {
      if (signal.aborted) throw abortError();
      if (map.isStyleLoaded() && map.areTilesLoaded()) {
        map.redraw();
        return true;
      }
      await nextMapEvent(map, 50);
      map.redraw();
    }
  }
  return false;
}

/** Transport icons as images the canvas can draw, white on the accent badge. */
async function iconImages(modes: (string | null)[]) {
  const out = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...new Set(modes.map((m) => m ?? "flight"))].map(async (mode) => {
      const svg = renderToStaticMarkup(createElement(transportMeta(mode).icon, { color: "#FFFFFF", size: 48, strokeWidth: 2.2, xmlns: "http://www.w3.org/2000/svg" } as Record<string, unknown>));
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode().catch(() => undefined);
      out.set(mode, img);
    }),
  );
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect) {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, r.r);
}

/** Paints one frame: map, drawn route, stops, icon and card inside the map's rectangle, then the poster on top. */
function paint(ctx: CanvasRenderingContext2D, map: MapLibreMap, p: Playback, f: Frame, o: RecordOptions, icons: Map<string, HTMLImageElement>) {
  const { width: W, height: H } = o.size;
  const r = o.mapRect;
  const k = Math.min(W, H) / 1080;
  ctx.save();
  ctx.fillStyle = o.background;
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, r);
  ctx.clip();
  ctx.drawImage(map.getCanvas(), r.x, r.y, r.w, r.h);
  const centerLng = map.getCenter().lng;
  const at = (lng: number, lat: number) => {
    let x = lng;
    while (x - centerLng > 180) x -= 360;
    while (x - centerLng < -180) x += 360;
    const pt = map.project([x, lat]);
    return [r.x + pt.x, r.y + pt.y] as const;
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const line of drawnLines(p, f.drawn)) {
    const pts = line.coords.map(([lng, lat]) => at(lng, lat));
    for (const [color, width] of [
      [o.colors.surface, 9 * k],
      [o.colors.accent, 4.5 * k],
    ] as const) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = line.ghost && color === o.colors.accent ? o.colors.muted : color;
      ctx.globalAlpha = line.ghost ? 0.6 : 1;
      ctx.setLineDash(line.ghost ? [2 * k, 10 * k] : []);
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // Stops reached so far, with their names.
  ctx.font = `600 ${Math.round(24 * k)}px ${o.fonts.body}`;
  p.stops.forEach((s, i) => {
    if (i > f.reached || (s.home && i > 0)) return;
    const [x, y] = at(s.lng, s.lat);
    ctx.beginPath();
    ctx.arc(x, y, (s.home ? 9 : 7) * k, 0, Math.PI * 2);
    ctx.fillStyle = s.home ? o.colors.surface : o.colors.ink;
    ctx.fill();
    ctx.lineWidth = 2.5 * k;
    ctx.strokeStyle = s.home ? o.colors.ink : o.colors.surface;
    ctx.stroke();
    if (f.card?.stop === i) return;
    ctx.lineWidth = 6 * k;
    ctx.strokeStyle = o.colors.surface;
    ctx.strokeText(s.name, x + 12 * k, y + 8 * k);
    ctx.fillStyle = o.colors.ink;
    ctx.fillText(s.name, x + 12 * k, y + 8 * k);
  });
  if (f.icon) {
    const [x, y] = at(f.icon.lng, f.icon.lat);
    const rr = 26 * k;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fillStyle = o.colors.accent;
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 14 * k;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3.5 * k;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    const img = icons.get(f.icon.mode ?? "flight");
    if (img) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((iconRotation(f.icon.mode, f.icon.bearing) * Math.PI) / 180);
      ctx.drawImage(img, -rr * 0.6, -rr * 0.6, rr * 1.2, rr * 1.2);
      ctx.restore();
    }
  }
  if (f.card && f.card.opacity > 0) {
    const [x, y] = at(p.stops[f.card.stop]!.lng, p.stops[f.card.stop]!.lat);
    const title = `${Math.round(46 * k)}px`;
    ctx.font = `600 ${title} ${o.fonts.display}`;
    const nameW = ctx.measureText(f.card.name).width;
    ctx.font = `500 ${Math.round(26 * k)}px ${o.fonts.body}`;
    const sub = f.card.label || (f.card.home ? "Home" : "");
    const subW = sub ? ctx.measureText(sub).width : 0;
    const w = Math.max(nameW, subW) + 56 * k;
    const h = (sub ? 112 : 78) * k;
    const bx = Math.min(r.x + r.w - w - 16 * k, Math.max(r.x + 16 * k, x - w / 2));
    const by = Math.max(r.y + 16 * k, y - h - 30 * k);
    ctx.globalAlpha = f.card.opacity;
    ctx.fillStyle = o.colors.surface;
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 24 * k;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 22 * k);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.textAlign = "center";
    ctx.fillStyle = o.colors.ink;
    ctx.font = `600 ${title} ${o.fonts.display}`;
    ctx.fillText(f.card.name, bx + w / 2, by + 58 * k);
    if (sub) {
      ctx.font = `500 ${Math.round(26 * k)}px ${o.fonts.body}`;
      ctx.fillStyle = o.colors.muted;
      ctx.fillText(sub, bx + w / 2, by + 94 * k);
    }
    ctx.textAlign = "start";
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  ctx.drawImage(o.chrome, 0, 0, W, H);
}

/** Seconds the last card stays up after the route is done. */
const TAIL_SECONDS = 1;

export async function recordRouteVideo(o: RecordOptions): Promise<EncodedVideo & { slowFrames: number }> {
  const p = buildPlayback(o.legs);
  if (p.legs.length === 0) throw new Error("This trip has no route to play yet.");
  ensureWorker();
  const host = document.createElement("div");
  // Sized in output pixels at pixel ratio 1, so the map renders at the chosen resolution whatever the window size.
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", width: `${o.mapRect.w}px`, height: `${o.mapRect.h}px`, pointerEvents: "none" });
  document.body.appendChild(host);
  const viewPx = Math.min(o.mapRect.w, o.mapRect.h);
  const first = frameAt(p, 0, viewPx);
  const map = new MapLibreMap({
    container: host,
    center: first.camera.center,
    zoom: first.camera.zoom,
    interactive: false,
    attributionControl: false,
    pixelRatio: 1,
    fadeDuration: 0,
    maxTileCacheSize: 4096,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    transformRequest,
  } as MapOptions);
  try {
    map.setStyle(styleFor(o.theme), STYLE_OPTIONS);
    await waitForLoad(map, 20_000, o.signal);
    // Country colours under the labels, see-through like on the live map.
    const topo = await import("world-atlas/countries-50m.json");
    const countries = countryCollection((topo.default ?? topo) as unknown as Topology<{ countries: GeometryCollection }>);
    const pairs = Object.entries(o.states).flatMap(([code, s]) => (o.shown[s] ? [code, o.colors[s]] : []));
    const before = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    map.addSource("video-countries", { type: "geojson", data: countries });
    const color = (fallback: string) => (pairs.length ? (["match", ["get", "code"], ...pairs, fallback] as unknown as ExpressionSpecification) : fallback);
    map.addLayer({ id: "video-fill", type: "fill", source: "video-countries", paint: { "fill-color": color("rgba(0,0,0,0)"), "fill-opacity": FILL_OPACITY } }, before);
    map.addLayer({ id: "video-border", type: "line", source: "video-countries", paint: { "line-color": color("rgba(0,0,0,0)"), "line-width": 1.2 } }, before);

    // Pre-warm: fly the whole route once, not recorded, so its tiles are cached before frame 0.
    const samples: number[] = [];
    for (let t = 0; t <= p.duration; t += 0.25) samples.push(t);
    samples.push(p.duration);
    for (let i = 0; i < samples.length; i++) {
      map.jumpTo(frameAt(p, samples[i]!, viewPx).camera);
      await mapFrameReady(map, o.signal);
      o.onProgress({ phase: "tiles", fraction: (i + 1) / samples.length });
    }
    const icons = await iconImages(p.legs.map((l) => l.mode));

    // The route plays over `seconds`, then the last card holds for the tail.
    const speed = p.duration / o.seconds;
    let slowFrames = 0;
    const out = await encodeVideo({
      width: o.size.width,
      height: o.size.height,
      seconds: o.seconds + TAIL_SECONDS,
      signal: o.signal,
      onProgress: (e) => o.onProgress({ phase: "rendering", ...e }),
      renderFrame: async (ctx, t, index) => {
        const f = frameAt(p, Math.min(p.duration, t * speed), viewPx);
        map.jumpTo(f.camera);
        const started = performance.now();
        const ready = await mapFrameReady(map, o.signal);
        const ms = performance.now() - started;
        if (!ready || ms > 1000) {
          slowFrames++;
          console.warn(`[video export] frame ${index} took ${Math.round(ms)} ms${ready ? "" : ", tiles still missing"}`);
        }
        paint(ctx, map, p, f, o, icons);
      },
    });
    return { ...out, slowFrames };
  } finally {
    map.remove();
    host.remove();
  }
}
