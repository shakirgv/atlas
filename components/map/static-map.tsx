"use client";
import dynamic from "next/dynamic";
import type { MapCountryState, MapStatus } from "@/lib/map-status";
import { cn } from "@/lib/utils";

export type StaticMapDot = {
  lat: number;
  lng: number;
  /** A number or letter inside a larger dot. */
  text?: string;
  kind?: "stop" | "home" | "minor";
  color?: string;
  label?: string;
  showLabel?: boolean;
};

export type StaticMapRoutePoint = { id: string; lat: number; lng: number; mode?: string | null; ghost?: boolean; legKey?: string };

export type StaticMapProps = {
  /** Countries coloured by their status, as on the live map. */
  states?: Record<string, Pick<MapCountryState, "status" | "display">>;
  /** Which statuses show; all by default. */
  layers?: Partial<Record<MapStatus, boolean>>;
  /** Extra country colours: ISO alpha-2 code → colour or `var(--x)`. */
  fills?: Record<string, string>;
  routes?: StaticMapRoutePoint[][];
  dots?: StaticMapDot[];
  /** Points to frame; none shows the whole world. */
  fit?: { lat: number; lng: number }[];
  maxZoom?: number;
  padding?: number;
  /** Follows the app's theme unless set. */
  theme?: "light" | "dark";
  /** What the map shows, for screen readers. */
  label: string;
  className?: string;
};

// MapLibre loads only where a map is on screen.
const Inner = dynamic(() => import("./static-map-inner"), { ssr: false, loading: () => <div className="size-full bg-ocean" /> });

/** A TomTom map that doesn't move: countries, a route and dots, framed once. For cards, share pages and print. */
export function StaticMap({ className, ...props }: StaticMapProps) {
  return (
    <div className={cn("relative isolate overflow-hidden bg-ocean", className)}>
      <Inner {...props} />
    </div>
  );
}
