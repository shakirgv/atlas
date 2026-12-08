"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import type { PhotoBadge } from "@/lib/photo-pins";
import type { MapTrip } from "@/lib/map-trips";
import type { Layers, MapCity, MapCountryState, RoutePoint } from "./world-map";

export type GlobeMapProps = {
  states: Record<string, MapCountryState>;
  routes?: RoutePoint[][];
  cities?: MapCity[];
  photoBadges?: { cities: PhotoBadge[]; countries: PhotoBadge[] };
  layers: Layers;
  onCountryClick?: (code: string, point: { x: number; y: number }) => void;
  highlight?: string | null;
  /** A trip leg (lib/trip-legs.ts key) to pick out: its line and both ends. */
  highlightLeg?: string | null;
  /** The trip "Play route" flies through; no button without one. */
  playTrip?: MapTrip | null;
  className?: string;
  controlsClassName?: string;
  /** Start framed on the route. */
  fitRoute?: boolean;
};

// MapLibre and the country shapes load only when the map is shown.
const Inner = dynamic(() => import("./globe-map-inner"), { ssr: false, loading: () => <Skeleton className="size-full rounded-none" /> });

/** The interactive world map on /map: a MapLibre globe (or flat map) with your countries, routes, cities and photos. */
export function GlobeMap(props: GlobeMapProps) {
  return <Inner {...props} className={cn("size-full", props.className)} />;
}
