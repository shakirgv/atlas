import { geoMercator, type GeoProjection } from "d3-geo";
import { worldMercator } from "@/lib/map-camera";

/**
 * A route map: the trip's cities joined in order, drawn over a TomTom map picture made for the same Mercator
 * projection (components/map/map-snapshot.ts). Used for the slideshow video's outro.
 */

export type RoutePoint = { lat: number; lng: number; name: string };
export type RoutePalette = { ocean: string; visited: string; route: string; dot: string; label: string; halo: string };

export const NIGHT_PALETTE: RoutePalette = { ocean: "#0B1220", visited: "#FF8A4C", route: "#FF8A4C", dot: "#FFFFFF", label: "#FFFFFF", halo: "#0B1220" };

/** Fits the points with a margin; one point (or none) gets a sensible regional or world view. */
export function routeProjection(width: number, height: number, points: RoutePoint[], pad = 0.14): GeoProjection {
  if (!points.length) return worldMercator({ x: 0, y: 0, w: width, h: height });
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

/**
 * The route drawn on a canvas, for a video frame: the map picture first (`base`, made for `routeProjection` at this
 * size), then the line, dots and names. `progress` (0–1) draws the route that far; `caption` is the map's copyright line.
 */
export function drawRouteMap(ctx: CanvasRenderingContext2D, width: number, height: number, points: RoutePoint[], base: CanvasImageSource | null, palette: RoutePalette, progress = 1, caption = "") {
  const projection = routeProjection(width, height, points);
  ctx.fillStyle = palette.ocean;
  ctx.fillRect(0, 0, width, height);
  if (base) ctx.drawImage(base, 0, 0, width, height);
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
  if (caption) {
    ctx.font = `500 ${Math.round(Math.max(10, width / 72))}px system-ui, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = palette.label;
    ctx.globalAlpha = 0.7;
    ctx.fillText(caption, width - width / 60, height - width / 60);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }
}


/** Cities in route order (by country order, then arrival), skipping ones without a location or repeats in a row. */
export function routePoints(countries: { id: string; order_index?: number | null; arrive_date?: string | null }[], cities: { trip_country_id: string; name: string; lat: number | null; lng: number | null; arrive_date?: string | null; order_index?: number | null }[]): RoutePoint[] {
  const order = new Map(countries.map((c, i) => [c.id, c.order_index ?? i]));
  const list = cities
    .filter((c) => order.has(c.trip_country_id) && c.lat != null && c.lng != null)
    .sort((a, b) => (a.arrive_date ?? "9999").localeCompare(b.arrive_date ?? "9999") || (order.get(a.trip_country_id)! - order.get(b.trip_country_id)!) || (a.order_index ?? 0) - (b.order_index ?? 0));
  return list.map((c) => ({ lat: c.lat!, lng: c.lng!, name: c.name })).filter((p, i, all) => i === 0 || p.name !== all[i - 1]!.name);
}
