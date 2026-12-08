/**
 * Pure helpers for the MapLibre world map (/map): country shapes, country colours and route lines as GeoJSON.
 * Nothing here touches the DOM, so it runs in tests.
 */
import { geoInterpolate } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, LineString, MultiPolygon, Polygon } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import { getCountryByCcn3 } from "@/lib/countries";
import { transportMeta } from "@/lib/transport";
import type { MapDisplayStatus, MapStatus } from "@/lib/map-status";

export type CountryProps = { code: string; name: string };
export type CountryCollection = FeatureCollection<Polygon | MultiPolygon, CountryProps>;

/** world-atlas countries as GeoJSON, each with its ISO alpha-2 code. Shapes with no known country are left out. */
export function countryCollection(topo: Topology<{ countries: GeometryCollection }>): CountryCollection {
  const all = feature(topo, topo.objects.countries) as FeatureCollection<Polygon | MultiPolygon>;
  const features: Feature<Polygon | MultiPolygon, CountryProps>[] = [];
  for (const f of all.features) {
    if (f.id === undefined || f.id === null || f.id === "") continue;
    const info = getCountryByCcn3(String(f.id));
    if (!info) continue;
    features.push({ type: "Feature", geometry: f.geometry, properties: { code: info.cca2, name: info.name } });
  }
  return { type: "FeatureCollection", features };
}

export type StatusColors = Record<MapStatus | "ongoing", string>;
type CountryState = { status: MapStatus; display?: MapDisplayStatus };

/**
 * `code, colour` pairs for a MapLibre `match` expression: every country with a shown status.
 * A country whose status layer is switched off gets no colour; an ongoing trip shows in the accent.
 */
export function countryColorPairs(states: Record<string, CountryState>, layers: Record<MapStatus, boolean>, colors: StatusColors): string[] {
  const out: string[] = [];
  for (const [code, s] of Object.entries(states)) {
    if (!layers[s.status]) continue;
    out.push(code, s.display === "ongoing" ? colors.ongoing : colors[s.status]);
  }
  return out;
}

type LatLng = { lat: number; lng: number };

/** Longitudes made continuous, so a line across the antimeridian goes the short way instead of across the world. */
export function unwrapLngs(coords: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lng, lat] of coords) {
    const prev = out[out.length - 1];
    let x = lng;
    if (prev) {
      while (x - prev[0] > 180) x -= 360;
      while (x - prev[0] < -180) x += 360;
    }
    out.push([x, lat]);
  }
  return out;
}

/** A leg as line coordinates: flights follow the great circle in small steps, ground modes go straight. */
export function legCoordinates(from: LatLng, to: LatLng, greatCircle: boolean, steps = 64): [number, number][] {
  if (!greatCircle) return unwrapLngs([
    [from.lng, from.lat],
    [to.lng, to.lat],
  ]);
  const at = geoInterpolate([from.lng, from.lat], [to.lng, to.lat]);
  return unwrapLngs(Array.from({ length: steps + 1 }, (_, i) => at(i / steps) as [number, number]));
}

/** The dash patterns route lines use; each gets its own layer, because a dash can't be set per line. */
export const ROUTE_DASHES = ["solid", "6 6", "0.5 5", "3 5", "1 5"] as const;
export type RouteDash = (typeof ROUTE_DASHES)[number];

export type RouteLegProps = { key: string; legKey: string; mode: string | null; dash: RouteDash; width: number; set: boolean; ghost: boolean };

type RoutePointLike = LatLng & { id: string; mode?: string | null; ghost?: boolean; legKey?: string };

/** The way home before it's booked: faint and dotted (same as GHOST_DASH on the SVG map). */
const GHOST: RouteDash = "1 5";

/** Every leg of every route as one line feature, styled by its transport mode. */
export function routeCollection(routes: RoutePointLike[][]): FeatureCollection<LineString, RouteLegProps> {
  const features: Feature<LineString, RouteLegProps>[] = [];
  routes.forEach((route, ri) =>
    route.slice(1).forEach((to, i) => {
      const from = route[i]!;
      const meta = transportMeta(to.mode);
      const ghost = Boolean(to.ghost);
      const dash = ghost ? GHOST : (ROUTE_DASHES as readonly string[]).includes(meta.arc.dash ?? "solid") ? ((meta.arc.dash ?? "solid") as RouteDash) : "solid";
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: legCoordinates(from, to, meta.arc.greatCircle || !to.mode) },
        properties: { key: `${ri}:${from.id}-${to.id}`, legKey: to.legKey ?? "", mode: to.mode ?? null, dash, width: ghost ? 1.4 : meta.arc.width, set: Boolean(to.mode) && !ghost, ghost },
      });
    }),
  );
  return { type: "FeatureCollection", features };
}

/** An SVG dash in pixels as MapLibre wants it: in line widths. */
export function dashInWidths(dash: RouteDash, width = 2): number[] | null {
  if (dash === "solid") return null;
  return dash.split(" ").map((n) => Math.max(0.01, Number(n) / width));
}
