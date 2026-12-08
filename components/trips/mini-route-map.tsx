import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import { cn } from "@/lib/utils";

const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
const land = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;

const WIDTH = 320;
const HEIGHT = 180;
/** A route inside one city still shows the country around it. */
const MIN_SPAN = 9;

export type MapPoint = { lat: number | null; lng: number | null };

/** The middle longitude of the points, safe across the date line. */
function middle(points: [number, number][]) {
  const x = points.reduce((s, [lng]) => s + Math.cos((lng * Math.PI) / 180), 0);
  const y = points.reduce((s, [lng]) => s + Math.sin((lng * Math.PI) / 180), 0);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** A small static map of the route in the World Map's colours: close in with a line on a short trip, dots on the whole world for a long one (a line through that many stops is a scribble). */
export function MiniRouteMap({ points, wholeWorld, className }: { points: MapPoint[]; wholeWorld?: boolean; className?: string }) {
  const route = points.flatMap((p): [number, number][] => (p.lat != null && p.lng != null ? [[p.lng, p.lat]] : []));
  if (!route.length) return null;
  const projection = geoNaturalEarth1();
  if (wholeWorld) projection.fitSize([WIDTH, HEIGHT], { type: "Sphere" });
  else {
    const centre = middle(route);
    const lat = route.reduce((s, p) => s + p[1], 0) / route.length;
    projection.rotate([-centre, 0]).fitExtent(
      [
        [22, 22],
        [WIDTH - 22, HEIGHT - 22],
      ],
      { type: "MultiPoint", coordinates: [...route, [centre - MIN_SPAN, lat - MIN_SPAN / 2], [centre + MIN_SPAN, lat + MIN_SPAN / 2]] },
    );
  }
  projection.clipExtent([
    [0, 0],
    [WIDTH, HEIGHT],
  ]);
  const path = geoPath(projection).digits(1);
  const dots = route.map((p) => projection(p)).filter((p): p is [number, number] => p !== null);
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={cn("block h-auto w-full", className)} role="img" aria-label="Map of the route">
      <rect width={WIDTH} height={HEIGHT} fill="var(--ocean)" />
      <path d={land.features.map((f) => path(f) ?? "").join("")} fill="var(--land)" stroke="var(--land-stroke)" strokeWidth={0.5} />
      {!wholeWorld && route.length > 1 && <path d={path({ type: "LineString", coordinates: route }) ?? ""} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {dots.map(([x, y], i) => (
        <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={wholeWorld ? 1.6 : 3.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={wholeWorld ? 0.4 : 1.5} />
      ))}
    </svg>
  );
}
