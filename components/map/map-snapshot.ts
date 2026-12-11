"use client";
import { tr } from "@/lib/i18n";
/**
 * TomTom map pictures for the exports (poster, recap, stats card, slideshow outro): a hidden MapLibre map is set to
 * a camera, waits until every tile is drawn, and hands back its canvas as an image. Pictures are made one at a time
 * (each needs its own WebGL context) and kept, so the same map isn't drawn twice.
 */
import { useEffect, useState } from "react";
import { Map as MapLibreMap, type ExpressionSpecification, type MapOptions, type StyleSpecification } from "maplibre-gl";
import type { GeometryCollection, Topology } from "topojson-specification";
import { countryCollection, type CountryCollection } from "@/lib/globe-map";
import { MIN_CAMERA_ZOOM } from "@/lib/map-camera";
import { abortError } from "@/lib/video/encode";
import { ensureWorker, STYLE_OPTIONS, styleFor, tomtomCaption, transformRequest } from "./maplibre";

export type SnapshotRequest = {
  /** The picture's size in map pixels (CSS pixels of the hidden map). */
  width: number;
  height: number;
  /** Device pixels per map pixel: 2 gives a picture twice as large with the same map on it. */
  pixelRatio: number;
  center: [number, number];
  zoom: number;
  theme: "light" | "dark";
  /** Country colours under the labels: ISO alpha-2 code → colour. */
  fills?: Record<string, string>;
  fillOpacity?: number;
};

/** Resolves once the map's style has loaded; false if it failed or took too long. */
export function waitForLoad(map: MapLibreMap, timeout: number, signal?: AbortSignal) {
  return new Promise<boolean>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      map.off("load", onLoad);
      map.off("error", onError);
      signal?.removeEventListener("abort", onAbort);
      resolve(ok);
    };
    const onLoad = () => finish(true);
    const onError = () => {
      if (!map.isStyleLoaded()) finish(false);
    };
    const onAbort = () => {
      clearTimeout(timer);
      map.off("load", onLoad);
      map.off("error", onError);
      reject(abortError());
    };
    const timer = setTimeout(() => finish(Boolean(map.isStyleLoaded())), timeout);
    map.once("load", onLoad);
    map.on("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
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

/**
 * Draws the map for its current camera and resolves once every tile and the style are loaded and drawn: the same
 * state as MapLibre's "idle". The map is redrawn synchronously here instead of waiting for its own render loop,
 * which the browser pauses in background tabs. Returns false when it gave up waiting.
 */
export async function mapFrameReady(map: MapLibreMap, signal?: AbortSignal, timeout = 3000, retries = 1): Promise<boolean> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const start = performance.now();
    // The first redraw asks for the tiles the new camera needs.
    map.redraw();
    while (performance.now() - start < timeout) {
      if (signal?.aborted) throw abortError();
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

let countries: Promise<CountryCollection> | null = null;
/** The 1:50m country shapes, loaded once. */
export function loadCountries() {
  countries ??= import("world-atlas/countries-50m.json").then((m) => countryCollection(((m as { default?: unknown }).default ?? m) as unknown as Topology<{ countries: GeometryCollection }>));
  return countries;
}

const OCEAN = { light: "#dfe7ea", dark: "#0b1220" };
const plainStyle = (theme: "light" | "dark"): StyleSpecification => ({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": OCEAN[theme] } }] });

/** Country colours under the base map's labels, see-through like on the live map, with a fine outline. */
export async function addCountryFills(map: MapLibreMap, fills: Record<string, string>, opacity: number, prefix = "snap") {
  const pairs = Object.entries(fills).flat();
  if (!pairs.length) return;
  const data = await loadCountries();
  const before = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
  const color = ["match", ["get", "code"], ...pairs, "rgba(0,0,0,0)"] as unknown as ExpressionSpecification;
  map.addSource(`${prefix}-countries`, { type: "geojson", data });
  map.addLayer({ id: `${prefix}-fill`, type: "fill", source: `${prefix}-countries`, paint: { "fill-color": color, "fill-opacity": opacity } }, before);
  map.addLayer({ id: `${prefix}-border`, type: "line", source: `${prefix}-countries`, paint: { "line-color": color, "line-width": 1, "line-opacity": 0.9 } }, before);
}

async function render(req: SnapshotRequest): Promise<string> {
  ensureWorker();
  const host = document.createElement("div");
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", width: `${req.width}px`, height: `${req.height}px`, pointerEvents: "none" });
  document.body.appendChild(host);
  const map = new MapLibreMap({
    container: host,
    center: req.center,
    zoom: Math.max(MIN_CAMERA_ZOOM, req.zoom),
    minZoom: MIN_CAMERA_ZOOM,
    interactive: false,
    attributionControl: false,
    pixelRatio: req.pixelRatio,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    transformRequest,
  } as MapOptions);
  try {
    map.setStyle(styleFor(req.theme), STYLE_OPTIONS);
    if (!(await waitForLoad(map, 20_000))) {
      console.warn("[map snapshot] TomTom style failed to load; using a plain background.");
      map.setStyle(plainStyle(req.theme));
      await waitForLoad(map, 5_000);
    }
    if (req.fills) await addCountryFills(map, req.fills, req.fillOpacity ?? 0.5);
    await mapFrameReady(map, undefined, 15_000, 0);
    const blob = await new Promise<Blob | null>((resolve) => map.getCanvas().toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error(tr("map.mapSnapshot.mapCouldNotDrawn"));
    return URL.createObjectURL(blob);
  } finally {
    map.remove();
    host.remove();
  }
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
/** One key per distinct picture; tiny float differences don't make a new one. */
export function snapshotKey(req: SnapshotRequest) {
  const fills = req.fills ? Object.entries(req.fills).sort(([a], [b]) => a.localeCompare(b)) : null;
  return JSON.stringify({ ...req, width: Math.round(req.width), height: Math.round(req.height), center: [r4(req.center[0]), r4(req.center[1])], zoom: r4(req.zoom), fills });
}

const MAX_KEPT = 24;
const cache = new Map<string, Promise<string | null>>();
const urls = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();
let busy = 0;
let waiting = 0;
let idleWaiters: (() => void)[] = [];

function checkIdle() {
  if (busy || waiting) return;
  const list = idleWaiters;
  idleWaiters = [];
  for (const w of list) w();
}

/** A picture of the map for this request, as an object URL; null if it couldn't be drawn. */
export function mapSnapshot(req: SnapshotRequest): Promise<string | null> {
  const key = snapshotKey(req);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  busy++;
  const job = queue
    .then(() => render({ ...req, width: Math.max(1, Math.round(req.width)), height: Math.max(1, Math.round(req.height)) }))
    .then(
      (url) => {
        urls.set(key, url);
        return url;
      },
      (e: unknown) => {
        console.warn("[map snapshot] failed:", e);
        cache.delete(key);
        return null;
      },
    )
    .finally(() => {
      busy--;
      checkIdle();
    });
  queue = job;
  cache.set(key, job);
  while (cache.size > MAX_KEPT) {
    const oldest = cache.keys().next().value as string;
    cache.delete(oldest);
    const url = urls.get(oldest);
    if (url) URL.revokeObjectURL(url);
    urls.delete(oldest);
  }
  return job;
}

/** Resolves when no map picture is waiting or being drawn: call before exporting what shows them. */
export function snapshotsIdle(): Promise<void> {
  if (!busy && !waiting) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

/**
 * The map picture for `req` (null: none wanted). While a new picture is drawn the last one stays up, and
 * `loading` is true. Quick successive changes (typing a title) only draw the last one.
 */
export function useMapSnapshot(req: SnapshotRequest | null, delay = 300): { url: string | null; loading: boolean } {
  const key = req ? snapshotKey(req) : "";
  const [state, setState] = useState<{ key: string; url: string | null }>({ key: "", url: null });
  useEffect(() => {
    if (!key) return;
    const want = JSON.parse(key) as SnapshotRequest;
    let live = true;
    const run = () =>
      void mapSnapshot(want).then((url) => {
        if (live) setState({ key, url });
      });
    if (cache.has(key)) {
      run();
      return () => {
        live = false;
      };
    }
    waiting++;
    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
      waiting--;
      run();
    }, delay);
    return () => {
      live = false;
      if (fired) return;
      clearTimeout(timer);
      waiting--;
      checkIdle();
    };
  }, [key, delay]);
  return { url: state.url, loading: Boolean(key) && state.key !== key };
}

/** TomTom's copyright line, which their terms ask to show with the map. */
export function useTomTomCaption() {
  const [caption, setCaption] = useState("©TomTom");
  useEffect(() => {
    let live = true;
    void tomtomCaption().then((c) => live && setCaption(c));
    return () => {
      live = false;
    };
  }, []);
  return caption;
}
