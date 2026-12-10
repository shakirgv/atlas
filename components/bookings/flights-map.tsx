"use client";
import { useEffect, useMemo, useRef } from "react";
import { LngLatBounds, Marker, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import type { FeatureCollection, LineString, Point } from "geojson";
import { legCoordinates } from "@/lib/globe-map";
import { mapAirports, mapRoutes, type FlightView } from "@/lib/flights";
import { cn } from "@/lib/utils";
import { useBaseMap, type MapLibreMap } from "@/components/map/maplibre";

export type FlightsMapPick = { kind: "route" | "airport"; key: string; label: string; ids: string[] };

const cssVar = (name: string, fallback: string) => (typeof document === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

/**
 * Every route as a great-circle arc (thicker for routes flown more often) and every airport as a dot sized by
 * its visits. A click on an arc or an airport picks its flights.
 */
export function FlightsMap({ flights, selected, onPick, className, label }: { flights: FlightView[]; selected: string | null; onPick: (p: FlightsMapPick | null) => void; className?: string; label: string }) {
  const routes = useMemo(() => mapRoutes(flights), [flights]);
  const airports = useMemo(() => mapAirports(flights), [flights]);
  const data = useMemo(() => {
    const maxRoute = Math.max(1, ...routes.map((r) => r.count));
    const maxVisits = Math.max(1, ...airports.map((a) => a.visits));
    const lines: FeatureCollection<LineString> = {
      type: "FeatureCollection",
      features: routes.map((r) => ({
        type: "Feature",
        properties: { key: r.route, label: r.route, ids: JSON.stringify(r.ids), width: 1.5 + 4.5 * Math.sqrt((r.count - 1) / Math.max(1, maxRoute - 1)) },
        geometry: { type: "LineString", coordinates: legCoordinates(r.from, r.to, true) },
      })),
    };
    const dots: FeatureCollection<Point> = {
      type: "FeatureCollection",
      features: airports.map((a) => ({
        type: "Feature",
        properties: { key: a.key, label: a.code ?? a.city ?? "", ids: JSON.stringify(a.ids), radius: 4 + 8 * Math.sqrt(a.visits / maxVisits) },
        geometry: { type: "Point", coordinates: [a.lng, a.lat] },
      })),
    };
    return { lines, dots };
  }, [routes, airports]);

  const latest = useRef({ data, onPick, selected });
  useEffect(() => {
    latest.current = { data, onPick, selected };
  });

  const addLayers = (m: MapLibreMap) => {
    const { data: d } = latest.current;
    const accent = cssVar("--accent", "#e8532f");
    const ink = cssVar("--ink", "#1c2430");
    const surface = cssVar("--surface", "#ffffff");
    if (!m.getSource("flights-lines")) m.addSource("flights-lines", { type: "geojson", data: d.lines });
    if (!m.getSource("flights-dots")) m.addSource("flights-dots", { type: "geojson", data: d.dots });
    if (!m.getLayer("flights-lines")) {
      m.addLayer({ id: "flights-lines", type: "line", source: "flights-lines", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": ["get", "width"], "line-opacity": 0.75 } });
      // A wide invisible line, so a thin arc is easy to click.
      m.addLayer({ id: "flights-lines-hit", type: "line", source: "flights-lines", paint: { "line-color": "#000", "line-width": 14, "line-opacity": 0 } });
      m.addLayer({ id: "flights-dots", type: "circle", source: "flights-dots", paint: { "circle-color": ink, "circle-radius": ["get", "radius"], "circle-stroke-color": surface, "circle-stroke-width": 2, "circle-opacity": 0.9 } });
    }
    paintSelection(m);
  };

  const paintSelection = (m: MapLibreMap) => {
    const sel = latest.current.selected ?? "";
    if (!m.getLayer("flights-lines")) return;
    m.setPaintProperty("flights-lines", "line-opacity", sel ? ["case", ["==", ["get", "key"], sel], 1, 0.25] : 0.75);
    m.setPaintProperty("flights-dots", "circle-color", ["case", ["==", ["get", "key"], sel], cssVar("--accent", "#e8532f"), cssVar("--ink", "#1c2430")]);
  };

  const { container, map } = useBaseMap({ center: [35, 40], zoom: 1.4, onStyle: addLayers, onClick: () => latest.current.onPick(null) });

  // Clicks and hover cursors on arcs and airports; airports win when both are under the pointer.
  useEffect(() => {
    if (!map) return;
    const pick = (kind: "route" | "airport") => (e: MapLayerMouseEvent) => {
      if (kind === "route" && map.queryRenderedFeatures(e.point, { layers: ["flights-dots"] }).length) return;
      const f = e.features?.[0];
      if (!f) return;
      e.originalEvent.stopPropagation();
      const p = f.properties as { key: string; label: string; ids: string };
      latest.current.onPick({ kind, key: p.key, label: p.label, ids: JSON.parse(p.ids) as string[] });
    };
    const onRoute = pick("route");
    const onAirport = pick("airport");
    const enter = () => (map.getCanvas().style.cursor = "pointer");
    const leave = () => (map.getCanvas().style.cursor = "");
    map.on("click", "flights-lines-hit", onRoute);
    map.on("click", "flights-dots", onAirport);
    for (const l of ["flights-lines-hit", "flights-dots"]) {
      map.on("mouseenter", l, enter);
      map.on("mouseleave", l, leave);
    }
    return () => {
      map.off("click", "flights-lines-hit", onRoute);
      map.off("click", "flights-dots", onAirport);
      for (const l of ["flights-lines-hit", "flights-dots"]) {
        map.off("mouseenter", l, enter);
        map.off("mouseleave", l, leave);
      }
    };
  }, [map]);

  // New data: update the sources and frame every airport once.
  const framed = useRef("");
  useEffect(() => {
    if (!map) return;
    (map.getSource("flights-lines") as GeoJSONSource | undefined)?.setData(data.lines);
    (map.getSource("flights-dots") as GeoJSONSource | undefined)?.setData(data.dots);
    const key = airports.map((a) => a.key).sort().join(",");
    if (airports.length && framed.current !== key) {
      framed.current = key;
      const b = new LngLatBounds();
      for (const a of airports) b.extend([a.lng, a.lat]);
      map.fitBounds(b, { padding: 48, maxZoom: 5, duration: 0 });
    }
  }, [map, data, airports]);

  // Airport codes as HTML labels beside the dots (the map's own fonts aren't known here).
  const labelKey = JSON.stringify(airports.map((a) => [a.key, a.lat, a.lng]));
  useEffect(() => {
    if (!map) return;
    const markers = airports.map((a) => {
      const el = document.createElement("span");
      el.setAttribute("aria-hidden", "true");
      el.className = "pointer-events-none mt-5 whitespace-nowrap text-[11px] font-semibold text-ink [paint-order:stroke] [-webkit-text-stroke:2.5px_var(--surface)]";
      el.textContent = a.code ?? a.city ?? "";
      return new Marker({ element: el, anchor: "top" }).setLngLat([a.lng, a.lat]).addTo(map);
    });
    return () => {
      for (const mk of markers) mk.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, labelKey]);

  useEffect(() => {
    if (map) paintSelection(map);
  }, [map, selected]);

  return <div ref={container} className={cn("size-full", className)} role="region" aria-label={label} />;
}
