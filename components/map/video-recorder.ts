"use client";
/**
 * Records "Play route" as a video: a hidden MapLibre map (TomTom tiles) follows the same timeline as the live
 * player (lib/route-playback.ts); each frame, its canvas, the drawn route, the moving icon, the city card and
 * the poster on top are painted into one canvas, which MediaRecorder records through captureStream.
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

/** MP4 when this browser can record it, else WebM. null when it can't record video at all. */
export function pickVideoFormat(): { mime: string; ext: "mp4" | "webm"; label: "MP4" | "WebM" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    { mime: "video/mp4;codecs=avc1.640028", ext: "mp4", label: "MP4" },
    { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4", label: "MP4" },
    { mime: "video/mp4", ext: "mp4", label: "MP4" },
    { mime: "video/webm;codecs=vp9", ext: "webm", label: "WebM" },
    { mime: "video/webm;codecs=vp8", ext: "webm", label: "WebM" },
    { mime: "video/webm", ext: "webm", label: "WebM" },
  ] as const;
  return candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? null;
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
  onProgress: (phase: "tiles" | "recording", fraction: number) => void;
  signal: AbortSignal;
};

const abortError = () => new DOMException("Recording cancelled", "AbortError");

function waitFor(map: MapLibreMap, event: "load" | "idle", timeout: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      clearTimeout(timer);
      map.off(event, done);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      map.off(event, done);
      done();
    }, timeout);
    map.once(event, done);
    signal.addEventListener("abort", onAbort, { once: true });
  });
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

export async function recordRouteVideo(o: RecordOptions): Promise<{ blob: Blob; mime: string; ext: "mp4" | "webm" }> {
  const format = pickVideoFormat();
  if (!format) throw new Error("This browser can't record video. Try Chrome, Edge or Safari.");
  const p = buildPlayback(o.legs);
  if (p.legs.length === 0) throw new Error("This trip has no route to play yet.");
  ensureWorker();
  const host = document.createElement("div");
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", width: `${o.mapRect.w}px`, height: `${o.mapRect.h}px`, pointerEvents: "none" });
  document.body.appendChild(host);
  const first = frameAt(p, 0, Math.min(o.mapRect.w, o.mapRect.h));
  const map = new MapLibreMap({
    container: host,
    center: first.camera.center,
    zoom: first.camera.zoom,
    interactive: false,
    attributionControl: false,
    pixelRatio: 1,
    fadeDuration: 0,
    maxTileCacheSize: 2048,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    transformRequest,
  } as MapOptions);
  let recorder: MediaRecorder | null = null;
  try {
    map.setStyle(styleFor(o.theme), STYLE_OPTIONS);
    await waitFor(map, "load", 20_000, o.signal);
    // Country colours under the labels, see-through like on the live map.
    const topo = await import("world-atlas/countries-50m.json");
    const countries = countryCollection((topo.default ?? topo) as unknown as Topology<{ countries: GeometryCollection }>);
    const pairs = Object.entries(o.states).flatMap(([code, s]) => (o.shown[s] ? [code, o.colors[s]] : []));
    const before = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    map.addSource("video-countries", { type: "geojson", data: countries });
    const color = (fallback: string) => (pairs.length ? (["match", ["get", "code"], ...pairs, fallback] as unknown as ExpressionSpecification) : fallback);
    map.addLayer({ id: "video-fill", type: "fill", source: "video-countries", paint: { "fill-color": color("rgba(0,0,0,0)"), "fill-opacity": FILL_OPACITY } }, before);
    map.addLayer({ id: "video-border", type: "line", source: "video-countries", paint: { "line-color": color("rgba(0,0,0,0)"), "line-width": 1.2 } }, before);

    // Load the tiles along the whole flight first, so the recording never waits on the network.
    const viewPx = Math.min(o.mapRect.w, o.mapRect.h);
    const samples: number[] = [];
    for (let t = 0; t <= p.duration; t += 0.5) samples.push(t);
    samples.push(p.duration);
    for (let i = 0; i < samples.length; i++) {
      map.jumpTo(frameAt(p, samples[i]!, viewPx).camera);
      await waitFor(map, "idle", 4000, o.signal);
      o.onProgress("tiles", (i + 1) / samples.length);
    }
    const icons = await iconImages(p.legs.map((l) => l.mode));

    const canvas = document.createElement("canvas");
    canvas.width = o.size.width;
    canvas.height = o.size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't draw the video.");
    const stream = canvas.captureStream(30);
    recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: o.size.width * o.size.height >= 1920 * 1080 ? 10_000_000 : 6_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((resolve) => recorder!.addEventListener("stop", () => resolve(), { once: true }));
    const speed = p.duration / o.seconds;
    const total = o.seconds + TAIL_SECONDS;
    // The first frame is on the canvas before recording starts, so the video doesn't open on black.
    map.jumpTo(first.camera);
    map.redraw();
    paint(ctx, map, p, first, o, icons);
    recorder.start(500);
    await new Promise<void>((resolve, reject) => {
      const start = performance.now();
      const tick = (now: number) => {
        if (o.signal.aborted) return reject(abortError());
        const e = (now - start) / 1000;
        const f = frameAt(p, Math.min(p.duration, e * speed), viewPx);
        map.jumpTo(f.camera);
        map.redraw();
        paint(ctx, map, p, f, o, icons);
        o.onProgress("recording", Math.min(1, e / total));
        if (e >= total) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((tr) => tr.stop());
    return { blob: new Blob(chunks, { type: format.mime.split(";")[0] }), mime: format.mime.split(";")[0]!, ext: format.ext };
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    map.remove();
    host.remove();
  }
}
