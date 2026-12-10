"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { AttributionControl, Map as MapLibreMap, Marker, type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike, type MapOptions } from "maplibre-gl";
import { countryColorPairs, dashInWidths, ROUTE_DASHES, routeCollection, type StatusColors } from "@/lib/globe-map";
import { MIN_CAMERA_ZOOM, WORLD_NORTH, WORLD_SOUTH } from "@/lib/map-camera";
import type { MapStatus } from "@/lib/map-status";
import { FILL_OPACITY } from "@/lib/status-palette";
import { cn } from "@/lib/utils";
import { ensureWorker, STYLE_OPTIONS, styleFor, tomtomCaption, transformRequest } from "./maplibre";
import { loadCountries } from "./map-snapshot";
import type { StaticMapProps } from "./static-map";

const ALL_ON: Record<MapStatus, boolean> = { visited: true, planned: true, wishlist: true, dream: true };

/** A colour MapLibre can use: `var(--x)` is read from the page's CSS. */
function resolve(color: string, css: CSSStyleDeclaration) {
  const m = /^var\((--[\w-]+)\)$/.exec(color.trim());
  return m ? css.getPropertyValue(m[1]!).trim() || "#888" : color;
}

function statusColors(css: CSSStyleDeclaration): StatusColors {
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { visited: v("--visited", "#0e7c7b"), planned: v("--planned", "#e59a27"), wishlist: v("--wishlist", "#7b6db0"), dream: v("--dream", "#97a3b4"), ongoing: v("--accent", "#e8532f") };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Bounds around the points, safe across the date line; null for no points. */
function boundsOf(points: { lat: number; lng: number }[]): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  // The narrowest window that holds every longitude: start after the widest gap between neighbours.
  const sorted = points.map((p) => p.lng).sort((a, b) => a - b);
  let gap = 360 - (sorted.at(-1)! - sorted[0]!);
  let start = sorted[0]!;
  for (let i = 1; i < sorted.length; i++) {
    const g = sorted[i]! - sorted[i - 1]!;
    if (g > gap) {
      gap = g;
      start = sorted[i]!;
    }
  }
  const shifted = sorted.map((l) => (l < start ? l + 360 : l));
  const lats = points.map((p) => p.lat);
  return [
    [Math.min(...shifted), Math.min(...lats)],
    [Math.max(...shifted), Math.max(...lats)],
  ];
}

const WORLD: LngLatBoundsLike = [
  [-179, WORLD_SOUTH],
  [179, WORLD_NORTH],
];

export default function StaticMapInner({ states, layers, fills, routes, dots, fit, maxZoom = 5, padding = 24, theme: forcedTheme, label, className }: StaticMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [styled, setStyled] = useState(0);
  const { resolvedTheme } = useTheme();
  const theme = forcedTheme ?? (resolvedTheme === "dark" ? "dark" : "light");
  const shownTheme = useRef(theme);
  const fitRef = useRef({ fit, maxZoom, padding });
  useLayoutEffect(() => {
    fitRef.current = { fit, maxZoom, padding };
  });

  const place = (m: MapLibreMap) => {
    const { fit: pts, maxZoom: mz, padding: pad } = fitRef.current;
    const w = m.getContainer().clientWidth;
    const h = m.getContainer().clientHeight;
    if (!w || !h) return;
    const p = Math.min(pad, w / 4, h / 4);
    const b = pts?.length ? boundsOf(pts) : null;
    if (!b) return m.fitBounds(WORLD, { padding: 0, duration: 0 });
    if (pts!.length === 1) return m.jumpTo({ center: b[0], zoom: Math.min(mz, 5) });
    m.fitBounds(b, { padding: p, maxZoom: mz, duration: 0 });
  };

  useEffect(() => {
    if (!container.current) return;
    ensureWorker();
    const m = new MapLibreMap({
      container: container.current,
      center: [15, 25],
      zoom: 0,
      minZoom: MIN_CAMERA_ZOOM,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      // Keeps the drawn frame, so printing the page shows the map.
      canvasContextAttributes: { preserveDrawingBuffer: true },
      transformRequest,
    } as MapOptions);
    m.setStyle(styleFor(shownTheme.current), STYLE_OPTIONS);
    let removed = false;
    void tomtomCaption().then((text) => {
      if (removed) return;
      const compact = (container.current?.clientWidth ?? 0) < 420;
      m.addControl(new AttributionControl({ compact, customAttribution: `<a href="https://www.tomtom.com/" target="_blank" rel="noopener">${escapeHtml(text)}</a>` }), "bottom-right");
    });
    m.on("style.load", () => setStyled((n) => n + 1));
    m.on("resize", () => place(m));
    place(m);
    setMap(m);
    return () => {
      removed = true;
      setMap(null);
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (!map || shownTheme.current === theme) return;
    shownTheme.current = theme;
    map.setStyle(styleFor(theme), STYLE_OPTIONS);
  }, [map, theme]);

  const fitKey = JSON.stringify([fit, maxZoom, padding]);
  useEffect(() => {
    if (map) place(map);
  }, [map, fitKey]);

  // Country colours and route lines, added again whenever a theme switch replaces the style.
  const dataKey = JSON.stringify([states, layers, fills, routes, resolvedTheme]);
  useEffect(() => {
    if (!map || !styled) return;
    let live = true;
    const css = getComputedStyle(document.documentElement);
    const pairs = [...(states ? countryColorPairs(states, { ...ALL_ON, ...layers }, statusColors(css)) : []), ...Object.entries(fills ?? {}).flatMap(([code, c]) => [code, resolve(c, css)])];
    const accent = resolve("var(--accent)", css);
    const muted = resolve("var(--muted)", css);
    void (async () => {
      if (pairs.length) {
        const data = await loadCountries();
        if (!live || !map.getStyle()) return;
        const before = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
        const color = ["match", ["get", "code"], ...pairs, "rgba(0,0,0,0)"] as unknown as ExpressionSpecification;
        const src = map.getSource("static-countries") as GeoJSONSource | undefined;
        if (src) src.setData(data);
        else map.addSource("static-countries", { type: "geojson", data });
        if (!map.getLayer("static-fill")) map.addLayer({ id: "static-fill", type: "fill", source: "static-countries", paint: { "fill-color": color, "fill-opacity": FILL_OPACITY } }, before);
        else map.setPaintProperty("static-fill", "fill-color", color);
        if (!map.getLayer("static-border")) map.addLayer({ id: "static-border", type: "line", source: "static-countries", paint: { "line-color": color, "line-width": 1, "line-opacity": 0.9 } }, before);
        else map.setPaintProperty("static-border", "line-color", color);
      } else {
        for (const id of ["static-fill", "static-border"]) if (map.getLayer(id)) map.removeLayer(id);
      }
      if (!live) return;
      const lines = routeCollection(routes ?? []);
      const src = map.getSource("static-routes") as GeoJSONSource | undefined;
      if (src) src.setData(lines);
      else map.addSource("static-routes", { type: "geojson", data: lines });
      for (const dash of ROUTE_DASHES) {
        const id = `static-route-${dash}`;
        const pattern = dashInWidths(dash);
        if (!map.getLayer(id))
          map.addLayer({
            id,
            type: "line",
            source: "static-routes",
            filter: ["==", ["get", "dash"], dash],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": accent, "line-width": ["get", "width"], "line-opacity": ["case", ["get", "ghost"], 0.5, 0.9], ...(pattern ? { "line-dasharray": pattern } : {}) },
          });
        map.setPaintProperty(id, "line-color", ["case", ["get", "ghost"], muted, accent]);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, styled, dataKey]);

  // Dots as HTML markers: numbered, home, plain, with an optional name beside them.
  const dotsKey = JSON.stringify(dots ?? []);
  useEffect(() => {
    if (!map || !dots?.length) return;
    const markers = dots.map((d) => {
      const el = document.createElement("div");
      el.className = "relative flex items-center";
      el.setAttribute("aria-hidden", "true");
      const dot = document.createElement("span");
      const size = d.text ? "size-[22px] text-[11px]" : d.kind === "home" ? "size-3" : d.kind === "minor" ? "size-2" : "size-2.5";
      dot.className = cn("num grid place-items-center rounded-full border-2 font-bold leading-none text-white", size, d.kind === "home" ? "border-ink bg-surface" : "border-surface");
      if (d.kind !== "home") dot.style.background = d.color ?? (d.text ? "var(--accent)" : "var(--ink)");
      if (d.text) dot.textContent = d.text;
      el.appendChild(dot);
      if (d.label && d.showLabel) {
        const name = document.createElement("span");
        name.className = "absolute left-full ml-1 whitespace-nowrap text-[11px] font-medium text-ink [paint-order:stroke] [-webkit-text-stroke:2.5px_var(--surface)]";
        name.textContent = d.label;
        el.appendChild(name);
      }
      return new Marker({ element: el, anchor: "center" }).setLngLat([d.lng, d.lat]).addTo(map);
    });
    return () => {
      for (const mk of markers) mk.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, dotsKey]);

  return <div ref={container} className={cn("size-full", className)} role="img" aria-label={label} />;
}
