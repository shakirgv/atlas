"use client";
import { useEffect, useMemo, useRef } from "react";
import { LngLatBounds, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import type { ItemStatus } from "@/lib/collections";
import { cn } from "@/lib/utils";
import { useBaseMap, type MapLibreMap } from "@/components/map/maplibre";

export type MapItem = { key: string; name: string; lat: number; lng: number; status: ItemStatus | null };

const cssVar = (name: string, fallback: string) => (typeof document === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

/** Every item as a dot in its status colour; visited and planned ones drawn on top. A click opens the item. */
export function CollectionMap({ items, selected, onPick, className, label }: { items: MapItem[]; selected: string | null; onPick: (key: string | null) => void; className?: string; label: string }) {
  const data = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: items.map((i) => ({
        type: "Feature",
        properties: { key: i.key, name: i.name, status: i.status ?? "none", rank: i.status === "visited" ? 3 : i.status === "planned" ? 2 : i.status === "wishlist" ? 1 : 0 },
        geometry: { type: "Point", coordinates: [i.lng, i.lat] },
      })),
    }),
    [items],
  );

  const latest = useRef({ data, onPick, selected });
  useEffect(() => {
    latest.current = { data, onPick, selected };
  });

  const addLayers = (m: MapLibreMap) => {
    if (!m.getSource("collection-dots")) m.addSource("collection-dots", { type: "geojson", data: latest.current.data });
    if (!m.getLayer("collection-dots")) {
      m.addLayer({
        id: "collection-dots",
        type: "circle",
        source: "collection-dots",
        layout: { "circle-sort-key": ["get", "rank"] },
        paint: {
          "circle-color": ["match", ["get", "status"], "visited", cssVar("--visited", "#0e7c7b"), "planned", cssVar("--planned", "#e59a27"), "wishlist", cssVar("--wishlist", "#7b6db0"), cssVar("--dream", "#97a3b4")],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["match", ["get", "status"], "none", 2.5, 4.5], 6, ["match", ["get", "status"], "none", 5, 8]],
          "circle-stroke-color": cssVar("--surface", "#ffffff"),
          "circle-stroke-width": 1.5,
          "circle-opacity": ["match", ["get", "status"], "none", 0.7, 0.95],
        },
      });
    }
    paintSelection(m);
  };

  const paintSelection = (m: MapLibreMap) => {
    if (!m.getLayer("collection-dots")) return;
    const sel = latest.current.selected ?? "";
    m.setPaintProperty("collection-dots", "circle-stroke-color", ["case", ["==", ["get", "key"], sel], cssVar("--ink", "#1c2430"), cssVar("--surface", "#ffffff")]);
    m.setPaintProperty("collection-dots", "circle-stroke-width", ["case", ["==", ["get", "key"], sel], 3, 1.5]);
  };

  const { container, map } = useBaseMap({ center: [30, 20], zoom: 1.2, onStyle: addLayers, onClick: () => latest.current.onPick(null) });

  useEffect(() => {
    if (!map) return;
    const pick = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      e.originalEvent.stopPropagation();
      latest.current.onPick((f.properties as { key: string }).key);
    };
    const enter = () => (map.getCanvas().style.cursor = "pointer");
    const leave = () => (map.getCanvas().style.cursor = "");
    map.on("click", "collection-dots", pick);
    map.on("mouseenter", "collection-dots", enter);
    map.on("mouseleave", "collection-dots", leave);
    return () => {
      map.off("click", "collection-dots", pick);
      map.off("mouseenter", "collection-dots", enter);
      map.off("mouseleave", "collection-dots", leave);
    };
  }, [map]);

  // New items: update the source and frame them once per set (a filter to one country zooms there).
  const framed = useRef("");
  useEffect(() => {
    if (!map) return;
    (map.getSource("collection-dots") as GeoJSONSource | undefined)?.setData(data);
    const key = `${items.length}:${items[0]?.key ?? ""}:${items.at(-1)?.key ?? ""}`;
    if (items.length && framed.current !== key) {
      framed.current = key;
      const b = new LngLatBounds();
      for (const i of items) b.extend([i.lng, i.lat]);
      map.fitBounds(b, { padding: 40, maxZoom: 6, duration: 0 });
    }
  }, [map, data, items]);

  useEffect(() => {
    if (map) paintSelection(map);
  }, [map, selected]);

  return <div ref={container} className={cn("size-full", className)} role="region" aria-label={label} />;
}
