"use client";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { CalendarClock, Flag, ListOrdered, Plus } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { SectionTitle } from "@/components/common/page-header";
import { DateShiftDialog } from "@/components/route/date-shift-dialog";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";
import type { ClimateStop } from "@/lib/climate";
import type { CountryVM } from "@/lib/data";
import { CARD_GRID_UP_TO, COMPACT_ROUTE_OVER, REGIONS, type RouteView, type StopFilter } from "@/lib/route-view";
import { CompactRoute } from "./compact-route";
import { RouteList } from "./route-list";
import { RouteTimeline } from "./route-timeline";
import { TripCountries } from "./trip-countries";

const RoutePasteDialog = dynamic(() => import("@/components/countries/route-paste-dialog").then((m) => m.RoutePasteDialog), { ssr: false });

/** The route and the countries of one trip, sharing one search, laid out beside the overview widgets. */
export function TripRouteSection({
  trip,
  route,
  countries,
  climateStops,
  widgets,
}: {
  trip: { id: string; title: string };
  route: RouteView;
  /** Full country rows, for the reorder dialog. */
  countries: CountryVM[];
  climateStops: Record<string, ClimateStop[]>;
  /** Most important first. */
  widgets: ReactNode[];
}) {
  const t = useTranslations();
  const ws = useWorkspace();
  const [tool, setTool] = useState<"reorder" | "shift" | null>(null);
  const [filter, setFilter] = useState<StopFilter>({ query: "", region: "" });
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const compact = route.stops.length > COMPACT_ROUTE_OVER;
  // Many countries: every widget beside the route, the dense grid full width under both.
  // A few: the left side is short, so only two widgets sit beside it and the rest go in rows below.
  const wide = route.stops.length > CARD_GRID_UP_TO;
  const beside = wide ? widgets : widgets.slice(0, 2);
  const below = widgets.slice(beside.length);
  const regions = useMemo(() => {
    const there = new Set(route.stops.map((s) => s.region));
    return REGIONS.filter((r) => there.has(r));
  }, [route.stops]);
  const select = useCallback((id: string) => setFocus((prev) => ({ id, n: (prev?.n ?? 0) + 1 })), []);
  const addCountries = () => ws.openQuickAdd({ kind: "country", tripId: trip.id });
  const countryList = route.stops.length > 0 && <TripCountries stops={route.stops} filter={filter} onFilter={setFilter} regions={regions} />;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          <section className="card p-4 sm:p-5" aria-labelledby="route-title">
            <SectionTitle
              action={
                <div className="flex flex-wrap justify-end gap-1.5">
                  {route.stops.length > 0 && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setTool("shift")}>
                        <CalendarClock /> {t("countries.shiftDates")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setTool("reorder")}>
                        <ListOrdered /> {t("countries.reorderRoute")}
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="secondary" onClick={addCountries}>
                    <Plus /> {t("trips.steps.countries.label")}
                  </Button>
                </div>
              }
            >
              <span id="route-title">{t("common.route")}</span>
            </SectionTitle>
            {route.stops.length ? (
              <div className="flex flex-col gap-5">
                <RouteTimeline stops={route.stops} onSelect={select} />
                {compact ? (
                  <CompactRoute route={route} tripId={trip.id} filter={filter} onFilter={setFilter} regions={regions} focus={focus} />
                ) : (
                  <div>
                    <p className="mb-2 text-xs text-muted">{t("trips.route.dragHint")}</p>
                    <RouteList route={route} tripId={trip.id} climateStops={climateStops} focus={focus} />
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                compact
                icon={Flag}
                title={t("trips.route.emptyTitle")}
                description={t("trips.route.emptyDescription")}
                action={
                  <Button onClick={addCountries}>
                    <Plus /> {t("trips.steps.countries.label")}
                  </Button>
                }
              />
            )}
          </section>
          {!wide && countryList}
        </div>
        {/* Before the widgets on a phone, under both columns on a wide screen. */}
        {wide && <div className="min-w-0 lg:order-last lg:col-span-12">{countryList}</div>}
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-4">{beside}</div>
      </div>
      {below.length > 0 && <div className="flex flex-wrap gap-6 *:min-w-64 *:grow *:basis-[30%]">{below}</div>}
      {tool === "shift" && <DateShiftDialog tripId={trip.id} onOpenChange={(o) => !o && setTool(null)} />}
      {tool === "reorder" && <RoutePasteDialog countries={countries} trips={[{ id: trip.id, title: trip.title }]} initialTripId={trip.id} onOpenChange={(o) => !o && setTool(null)} />}
    </>
  );
}
