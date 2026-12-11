import { useTranslations } from "next-intl";
import { StaticMap } from "@/components/map/static-map";
import { roundCoord } from "@/lib/geo";
import type { PublicPoint } from "@/lib/share";

/**
 * The places of a shared story on a TomTom map. Points reach the visitor's browser rounded to about 11 km,
 * whichever location setting was chosen: the map shows the whole world, where finer detail can't be seen anyway.
 */
export function PublicMap({ countries, points }: { countries: string[]; points: PublicPoint[] }) {
  const t = useTranslations();
  const route = points.map((p, i) => ({ id: String(i), lat: roundCoord(p.lat), lng: roundCoord(p.lng) }));
  return (
    <StaticMap
      label={t("share.storyMap")}
      fills={Object.fromEntries(countries.map((c) => [c, "var(--visited)"]))}
      routes={route.length > 1 ? [route] : []}
      dots={route.map((p) => ({ lat: p.lat, lng: p.lng, color: "var(--accent)" }))}
      className="block aspect-[96/50] w-full"
    />
  );
}
