import { useTranslations } from "next-intl";
import { Route } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Travel day", or "Travel day · Moscow → St. Petersburg" when the route isn't shown beside it already. */
export function TravelDayBadge({ route, className }: { route?: string; className?: string }) {
  const t = useTranslations();
  return (
    <span
      className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-ink", className)}
      title={route ? t("cities.detail.travelDayTitle", { route }) : t("itinerary.travelDayHint")}
      data-testid="travel-day-chip"
    >
      <Route className="size-3 shrink-0 text-planned" />
      <span className="shrink-0">{t("cities.detail.travelDay")}</span>
      {route && <span className="truncate text-muted">· {route}</span>}
    </span>
  );
}
