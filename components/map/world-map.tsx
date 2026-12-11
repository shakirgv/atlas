"use client";
import { useTranslations } from "next-intl";
import { geoPath, type GeoProjection } from "d3-geo";
import { Camera } from "lucide-react";
import { arcMidpoint } from "@/lib/geo";
import type { MapCountryState } from "@/lib/map-status";
import { transportMeta, TRANSPORT_META } from "@/lib/transport";
import { TRANSPORT_MODES, type TransportMode } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Shared shapes of the world map's data (routes, cities, layers), route legs drawn by a projection for the
 * exports, and the layer legend. The maps themselves are TomTom maps: globe-map, static-map and map-snapshot.
 */

/**
 * Screen positions get rounded: Node and the browser can differ in the last digits of the same
 * calculation, and React reports that as a hydration mismatch. A hundredth of a unit can't be seen.
 */
const r2 = (n: number) => Math.round(n * 100) / 100;

export type { MapCountryState };
export type RoutePoint = {
  id: string;
  code: string;
  lat: number;
  lng: number;
  name?: string;
  /** How I get HERE from the previous point (first point: from home). */
  mode?: string | null;
  note?: string | null;
  /** The home point that starts a route (not numbered). */
  home?: boolean;
  /** A later stop inside the same country (small dot instead of a number). */
  minor?: boolean;
  /** The way back home at the end of a trip. */
  ret?: boolean;
  /** A leg that isn't booked yet, drawn as a faint dotted reminder (the way home). */
  ghost?: boolean;
  /** The trip leg (lib/trip-legs.ts) that arrives here, for highlighting it from the route panel. */
  legKey?: string;
};

export type RouteLeg = { key: string; from: RoutePoint; to: RoutePoint; d: string; mid: [number, number]; mode: string | null; greatCircle: boolean; length: number };

/** The way home before it's booked: a faint dotted line. */
export const GHOST_DASH = "1 5";

/** Build drawable legs: flights follow the great circle, ground modes a straight projected line. */
export function buildRouteLegs(route: RoutePoint[], proj: GeoProjection): RouteLeg[] {
  const p = geoPath(proj);
  return route.slice(1).map((to, i) => {
    const from = route[i]!;
    const meta = transportMeta(to.mode);
    const a = proj([from.lng, from.lat]) ?? [0, 0];
    const b = proj([to.lng, to.lat]) ?? [0, 0];
    const gc = meta.arc.greatCircle || !to.mode;
    const d = gc ? (p({ type: "LineString", coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }) ?? "") : `M${a[0]},${a[1]}L${b[0]},${b[1]}`;
    const m = gc ? arcMidpoint(from, to) : null;
    const mid = (m ? proj([m.lng, m.lat]) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) ?? [0, 0];
    return { key: `${from.id}-${to.id}`, from, to, d, mid: [r2(mid[0]), r2(mid[1])] as [number, number], mode: to.mode ?? null, greatCircle: gc, length: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  });
}

/** Transport modes used in the given routes (for the legend). */
export function modesInUse(routes: RoutePoint[][]): TransportMode[] {
  const set = new Set(routes.flatMap((r) => r.slice(1).map((p) => p.mode)).filter(Boolean));
  return TRANSPORT_MODES.filter((m) => set.has(m));
}
export type MapCity = { id: string; name: string; lat: number; lng: number };
export type Layers = { visited: boolean; planned: boolean; wishlist: boolean; dream: boolean; route: boolean; cities: boolean; photos: boolean };
/** Dream countries (someday trips) stay hidden until their chip is switched on. */
export const DEFAULT_LAYERS: Layers = { visited: true, planned: true, wishlist: true, dream: false, route: true, cities: true, photos: false };

export function MapLegend({ layers, onToggle, className, modes = [], hasPhotos, hasDream }: { layers: Layers; onToggle?: (key: keyof Layers) => void; className?: string; modes?: TransportMode[]; hasPhotos?: boolean; hasDream?: boolean }) {
  const t = useTranslations();
  const items: { key: keyof Layers; label: string; color: string }[] = [
    { key: "visited", label: t("enums.geoStatus.visited"), color: "var(--visited)" },
    { key: "planned", label: t("enums.geoStatus.planned"), color: "var(--planned)" },
    { key: "wishlist", label: t("enums.geoStatus.wishlist"), color: "var(--wishlist)" },
    ...(hasDream ? [{ key: "dream" as const, label: t("map.dream"), color: "var(--dream)" }] : []),
    { key: "route", label: t("common.route"), color: "var(--accent)" },
    { key: "cities", label: t("common.cities"), color: "var(--ink)" },
    ...(hasPhotos ? [{ key: "photos" as const, label: t("common.photos"), color: "var(--ink)" }] : []),
  ];
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="group" aria-label={t("common.mapLayers")}>
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          aria-pressed={layers[i.key]}
          disabled={!onToggle}
          onClick={() => onToggle?.(i.key)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 text-xs font-medium backdrop-blur transition-opacity disabled:cursor-default",
            !layers[i.key] && "opacity-45",
          )}
        >
          {i.key === "route" ? (
            <span className="h-0.5 w-3.5 rounded-full" style={{ background: i.color }} />
          ) : i.key === "cities" ? (
            <span className="size-2 rounded-full border-[1.5px] bg-surface" style={{ borderColor: i.color }} />
          ) : i.key === "photos" ? (
            <Camera className="size-3.5" style={{ color: i.color }} />
          ) : (
            <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          )}
          {i.label}
        </button>
      ))}
      {layers.route &&
        modes.map((m) => {
          const meta = TRANSPORT_META[m];
          return (
            <span key={m} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 text-xs font-medium backdrop-blur">
              <svg width="18" height="6" aria-hidden className="shrink-0">
                <line x1="1" y1="3" x2="17" y2="3" stroke="var(--accent)" strokeWidth={Math.min(2.5, meta.arc.width)} strokeLinecap="round" strokeDasharray={meta.arc.dash ?? undefined} />
              </svg>
              <meta.icon className="size-3.5 text-accent" />
              {meta.label}
            </span>
          );
        })}
    </div>
  );
}
