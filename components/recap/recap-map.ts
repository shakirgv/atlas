"use client";
import { useMemo } from "react";
import type { GeoProjection } from "d3-geo";
import { buildRouteLegs, type RouteLeg, type RoutePoint as MapPoint } from "@/components/map/world-map";
import { mapSnapshot, useMapSnapshot, type SnapshotRequest } from "@/components/map/map-snapshot";
import { cameraFor } from "@/lib/map-camera";
import { posterProjection, type Rect } from "@/lib/poster";
import { STATUS_PALETTE } from "@/lib/status-palette";
import type { RecapSlide } from "@/lib/recap";

export type MapSlide = Extract<RecapSlide, { key: "map" | "someday" }>;
export type RecapMapPlan = { rect: Rect; projection: GeoProjection; legs: RouteLeg[]; points: MapPoint[]; base: SnapshotRequest; filled: SnapshotRequest };
export type RecapMapUrls = { base: string | null; filled: string | null };

export const MAP_RECT: Rect = { x: 0, y: 360, w: 1080, h: 1240 };

/** The map's own status colours: visited, planned, dream. */
const fillColor = (slide: MapSlide) => (slide.key === "someday" ? STATUS_PALETTE.dark.dream : slide.dashed ? STATUS_PALETTE.dark.planned : STATUS_PALETTE.dark.visited);

/** Where the map sits, how it's projected, the legs of each trip, and the two TomTom pictures (plain, then with my countries filled). */
export function recapMapPlan(slide: MapSlide): RecapMapPlan {
  const rect = MAP_RECT;
  const span = Math.max(...slide.route.map((r) => r.lng)) - Math.min(...slide.route.map((r) => r.lng));
  const projection = posterProjection(rect, span > 140 ? "world" : "trip", slide.route);
  const points: MapPoint[] = slide.route.map((r, i) => ({ id: String(i), code: "", lat: r.lat, lng: r.lng, name: r.name, mode: r.mode }));
  // Each trip is its own line: the end of one trip doesn't fly to the start of the next.
  const legs: RouteLeg[] = [];
  let from = 0;
  for (let i = 1; i <= slide.route.length; i++) {
    if (i === slide.route.length || slide.route[i]!.tripId !== slide.route[from]!.tripId) {
      legs.push(...buildRouteLegs(points.slice(from, i), projection));
      from = i;
    }
  }
  const camera = cameraFor(projection, rect);
  const base: SnapshotRequest = { width: rect.w, height: rect.h, pixelRatio: 1, ...camera, theme: "dark" };
  const fills = Object.fromEntries(slide.countries.map((c) => [c, fillColor(slide)]));
  return { rect, projection, legs, points, base, filled: { ...base, fills, fillOpacity: 0.45 } };
}

/** The pictures for a map slide on screen. */
export function useRecapMap(slide: RecapSlide | undefined): { plan: RecapMapPlan | null; urls: RecapMapUrls } {
  const isMap = slide && (slide.key === "map" || slide.key === "someday");
  const plan = useMemo(() => (isMap ? recapMapPlan(slide as MapSlide) : null), [isMap, slide]);
  const base = useMapSnapshot(plan?.base ?? null);
  const filled = useMapSnapshot(plan?.filled ?? null);
  return { plan, urls: { base: base.url, filled: filled.url } };
}

/** The same pictures for an export, once they are drawn. */
export async function loadRecapMap(slide: MapSlide): Promise<{ plan: RecapMapPlan; urls: RecapMapUrls }> {
  const plan = recapMapPlan(slide);
  const [base, filled] = await Promise.all([mapSnapshot(plan.base), mapSnapshot(plan.filled)]);
  return { plan, urls: { base, filled } };
}
