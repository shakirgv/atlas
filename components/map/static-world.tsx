import { useTranslations } from "next-intl";
import { StaticMap } from "./static-map";

/** A decorative TomTom world map, a few countries picked out in the accent colour. */
export function StaticWorld({ className, highlight = [] }: { className?: string; highlight?: string[] }) {
  const t = useTranslations();
  return <StaticMap label={t("dashboard.map.title")} fills={Object.fromEntries(highlight.map((c) => [c, "var(--accent)"]))} className={className} />;
}
