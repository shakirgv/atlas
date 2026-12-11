import { useTranslations } from "next-intl";
import { StaticMap } from "@/components/map/static-map";
import { roundCoord } from "@/lib/geo";
import { cn } from "@/lib/utils";

export type MapPoint = { lat: number | null; lng: number | null };

/**
 * A small TomTom map of the route: close in with a line on a short trip, dots on the whole world for a long one
 * (a line through that many stops is a scribble). Points go to the browser rounded to about 11 km, as on share pages.
 */
export function MiniRouteMap({ points, wholeWorld, className }: { points: MapPoint[]; wholeWorld?: boolean; className?: string }) {
  const t = useTranslations();
  const route = points.flatMap((p, i) => (p.lat != null && p.lng != null ? [{ id: String(i), lat: roundCoord(p.lat), lng: roundCoord(p.lng) }] : []));
  if (!route.length) return null;
  return (
    <StaticMap
      label={t("trips.route.mapLabel")}
      routes={wholeWorld || route.length < 2 ? [] : [route.map((p) => ({ ...p, mode: "other" }))]}
      dots={route.map((p) => ({ lat: p.lat, lng: p.lng, kind: wholeWorld ? "minor" : "stop", color: "var(--accent)" }))}
      fit={wholeWorld ? undefined : route}
      maxZoom={5}
      padding={22}
      className={cn("block aspect-[16/9] w-full", className)}
    />
  );
}
