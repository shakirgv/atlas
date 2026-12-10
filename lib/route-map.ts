import { geoMercator, geoNaturalEarth1, geoPath, type GeoProjection } from "d3-geo";
import { feature } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import { getCountry } from "@/lib/countries";

/**
 * A static route map: the trip's cities joined in order, on the world-atlas country shapes the World Map
 * export uses. The same projection draws an SVG (the journal) and a canvas frame (the video outro).
 */

const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
export const WORLD_FEATURES = (feature(topo, topo.objects.countries) as FeatureCollection<Geometry>).features;

export type RoutePoint = { lat: number; lng: number; name: string };
export type RoutePalette = { ocean: string; land: string; landStroke: string; visited: string; route: string; dot: string; label: string; halo: string };

export const PAPER_PALETTE: RoutePalette = { ocean: "#EEF2F5", land: "#E2DDD3", landStroke: "#FFFFFF", visited: "#F2C7A5", route: "#D9480F", dot: "#15181E", label: "#15181E", halo: "#FFFFFF" };
export const NIGHT_PALETTE: RoutePalette = { ocean: "#0B1220", land: "#1E2633", landStroke: "#0B1220", visited: "#5B3A2A", route: "#FF8A4C", dot: "#FFFFFF", label: "#FFFFFF", halo: "#0B1220" };

/** Fits the points with a margin; one point (or none) gets a sensible regional or world view. */
export function routeProjection(width: number, height: number, points: RoutePoint[], pad = 0.14): GeoProjection {
  if (!points.length) return geoNaturalEarth1().fitSize([width, height], { type: "Sphere" });
  const p = geoMercator().fitExtent(
    [
      [width * pad, height * pad],
      [width * (1 - pad), height * (1 - pad)],
    ],
    { type: "MultiPoint", coordinates: points.map((q) => [q.lng, q.lat]) },
  );
  // A single city, or cities very close together: zoom out to show the region around them.
  const maxScale = Math.min(width, height) * 6;
  if (points.length === 1 || !Number.isFinite(p.scale()) || p.scale() > maxScale) {
    const lat = points.reduce((s, q) => s + q.lat, 0) / points.length;
    const lng = points.reduce((s, q) => s + q.lng, 0) / points.length;
    return geoMercator().center([lng, lat]).scale(maxScale).translate([width / 2, height / 2]);
  }
  return p;
}

/** The ccn3 ids of these ISO codes, for colouring visited countries. */
export const visitedIds = (codes: string[]) => new Set(codes.map((c) => getCountry(c)?.ccn3).filter((x): x is string => Boolean(x)).map((x) => String(Number(x))).flatMap((x) => [x, x.padStart(3, "0")]));

/** The SVG paths for a route map: countries, then the route line and the city dots. */
export function routeMapPaths(width: number, height: number, points: RoutePoint[], codes: string[]) {
  const projection = routeProjection(width, height, points);
  const path = geoPath(projection);
  const ids = visitedIds(codes);
  const countries = WORLD_FEATURES.map((f) => ({ id: String(f.id ?? ""), d: path(f) ?? "", visited: ids.has(String(f.id ?? "")) })).filter((c) => c.d);
  const line = points.length > 1 ? (path({ type: "LineString", coordinates: points.map((q) => [q.lng, q.lat]) }) ?? "") : "";
  const dots = points.map((q) => {
    const [x, y] = projection([q.lng, q.lat]) ?? [0, 0];
    return { x, y, name: q.name };
  });
  return { countries, line, dots };
}

/** The same map drawn on a canvas, for a video frame. `progress` (0–1) draws the route that far. */
export function drawRouteMap(ctx: CanvasRenderingContext2D, width: number, height: number, points: RoutePoint[], codes: string[], palette: RoutePalette, progress = 1) {
  const projection = routeProjection(width, height, points);
  const path = geoPath(projection, ctx);
  const ids = visitedIds(codes);
  ctx.fillStyle = palette.ocean;
  ctx.fillRect(0, 0, width, height);
  ctx.lineWidth = Math.max(1, width / 900);
  for (const f of WORLD_FEATURES) {
    ctx.beginPath();
    path(f);
    ctx.fillStyle = ids.has(String(f.id ?? "")) ? palette.visited : palette.land;
    ctx.fill();
    ctx.strokeStyle = palette.landStroke;
    ctx.stroke();
  }
  const xy = points.map((q) => projection([q.lng, q.lat]) ?? [0, 0]);
  if (xy.length > 1 && progress > 0) {
    const segments = xy.length - 1;
    const upto = progress * segments;
    ctx.beginPath();
    ctx.moveTo(xy[0]![0], xy[0]![1]);
    for (let i = 1; i <= Math.ceil(upto) && i < xy.length; i++) {
      const u = Math.min(1, upto - (i - 1));
      const [ax, ay] = xy[i - 1]!;
      const [bx, by] = xy[i]!;
      ctx.lineTo(ax + (bx - ax) * u, ay + (by - ay) * u);
    }
    ctx.strokeStyle = palette.route;
    ctx.lineWidth = Math.max(2, width / 260);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  const r = Math.max(3, width / 160);
  const font = Math.round(Math.max(12, width / 42));
  ctx.font = `600 ${font}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  xy.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = palette.dot;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r / 2);
    ctx.strokeStyle = palette.halo;
    ctx.stroke();
    const name = points[i]!.name;
    ctx.lineWidth = Math.max(3, font / 4);
    ctx.strokeStyle = palette.halo;
    ctx.strokeText(name, x + r * 2, y);
    ctx.fillStyle = palette.label;
    ctx.fillText(name, x + r * 2, y);
  });
}

/** Cities in route order (by country order, then arrival), skipping ones without a location or repeats in a row. */
export function routePoints(countries: { id: string; order_index?: number | null; arrive_date?: string | null }[], cities: { trip_country_id: string; name: string; lat: number | null; lng: number | null; arrive_date?: string | null; order_index?: number | null }[]): RoutePoint[] {
  const order = new Map(countries.map((c, i) => [c.id, c.order_index ?? i]));
  const list = cities
    .filter((c) => order.has(c.trip_country_id) && c.lat != null && c.lng != null)
    .sort((a, b) => (a.arrive_date ?? "9999").localeCompare(b.arrive_date ?? "9999") || (order.get(a.trip_country_id)! - order.get(b.trip_country_id)!) || (a.order_index ?? 0) - (b.order_index ?? 0));
  return list.map((c) => ({ lat: c.lat!, lng: c.lng!, name: c.name })).filter((p, i, all) => i === 0 || p.name !== all[i - 1]!.name);
}
