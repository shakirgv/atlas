"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, CalendarX2, Flag, GripVertical, Images, LayoutGrid, List, ListOrdered, ListX, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { reorderCountries } from "@/actions/countries";
import type { CountryVM } from "@/lib/data";
import type { DisplayStatus } from "@/lib/types";
import { filterCountries, isMissingDates, isMissingItinerary, listFiltersToQuery, mergeCardStats, mergeCountries, parseListFilters, routeNumbers, type CountryCardStats, type ItineraryStats, type ListFilters, type ListSort } from "@/lib/country-list";
import { ScopeToggle, useViewScope } from "@/components/common/scope-toggle";
import { GEO_STATUS_META } from "@/lib/status";
import { cn } from "@/lib/utils";
import { CountryCard } from "@/components/cards/cards";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { FilterChip, Segmented } from "@/components/ui/misc";
import { rememberListSpot, replaceListQuery, useRestoreListScroll } from "@/hooks/use-list-return";
import { CountriesList } from "./countries-list";
import { useWorkspace } from "@/components/shell/workspace";
import { ManageCoversDialog } from "@/components/cover/manage-covers-dialog";
import { DateShiftDialog } from "@/components/route/date-shift-dialog";

// Holds the country names in every spelling, so it loads when it is opened.
const RoutePasteDialog = dynamic(() => import("./route-paste-dialog").then((m) => m.RoutePasteDialog), { ssr: false });

const STATUSES: (DisplayStatus | "all")[] = ["all", "ongoing", "planned", "visited", "wishlist"];

type ListCountry = CountryVM & { stopIds?: string[]; tripIds?: string[] };

function SortableCard({ c, cityCount, dayCount, showTrip, draggable, stats, currency }: { c: ListCountry; cityCount: number; dayCount: number; showTrip: boolean; draggable: boolean; stats?: CountryCardStats; currency: string }) {
  const t = useTranslations();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: c.id, disabled: !draggable });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative", isDragging && "z-20 opacity-90")}>
      <CountryCard c={c} cityCount={cityCount} dayCount={dayCount} showTrip={showTrip} extra={{ stats, currency, tripCount: c.tripIds?.length, statusClassName: draggable ? "mr-10" : undefined }} />
      {draggable && (
        <button
          type="button"
          aria-label={t("countries.dragReorder", { name: c.name })}
          className="absolute right-3 top-3 grid size-8 cursor-grab touch-none place-items-center rounded-full bg-black/40 text-white opacity-80 backdrop-blur-md hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>
      )}
    </div>
  );
}

const SCOPE_KEY = "atlas-countries-scope";

export function CountriesView({
  countries: allCountries,
  cityCounts,
  stats,
  cardStats,
  trips: allTrips,
  tripId,
  currency,
}: {
  countries: CountryVM[];
  cityCounts: Record<string, number>;
  stats: Record<string, ItineraryStats>;
  cardStats: Record<string, CountryCardStats>;
  trips: { id: string; title: string; dream: boolean }[];
  /** The trip in focus; null when the workspace shows every trip. */
  tripId: string | null;
  currency: string;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const params = useSearchParams();
  const scope = useViewScope(SCOPE_KEY, Boolean(tripId));
  const singleTrip = scope === "trip";
  // This trip: its stops. All trips: every country once, across the trips that are not dreams.
  const trips = useMemo(() => (singleTrip ? allTrips.filter((t) => t.id === tripId) : allTrips.filter((t) => !t.dream)), [allTrips, singleTrip, tripId]);
  const countries: ListCountry[] = useMemo(
    () => (singleTrip ? allCountries.filter((c) => c.trip_id === tripId) : mergeCountries(allCountries, new Set(allTrips.filter((t) => t.dream).map((t) => t.id)), tripId)),
    [allCountries, allTrips, singleTrip, tripId],
  );
  const cardFor = (c: ListCountry) => mergeCardStats(cardStats, c.id, c.stopIds ?? [c.id]);
  const cityCountFor = (c: ListCountry) => (c.stopIds ?? [c.id]).reduce((s, id) => s + (cityCounts[id] ?? 0), 0);
  // Stops of the trip being reordered, and only real stops: a merged card stands for several.
  const toolCountries = useMemo(() => (singleTrip ? countries : allCountries.filter((c) => trips.some((t) => t.id === c.trip_id))), [singleTrip, countries, allCountries, trips]);
  const continents = useMemo(() => Array.from(new Set(countries.map((c) => c.region).filter(Boolean))).sort(), [countries]);
  const [filters, setFilters] = useState<ListFilters>(() => parseListFilters(params, { continents, tripIds: trips.map((t) => t.id) }));
  const { query, status, continent, trip: tripFilter, sort, view, missingDates, missingItinerary } = filters;
  const set = (patch: Partial<ListFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const [order, setOrder] = useState(countries);
  const [tool, setTool] = useState<"reorder" | "shift" | "covers" | null>(null);
  const [, start] = useTransition();
  useEffect(() => {
    const t = setTimeout(() => setOrder(countries), 0);
    return () => clearTimeout(t);
  }, [countries]);

  const filtered = useMemo(() => filterCountries(order, filters, stats), [order, filters, stats]);
  const numbers = useMemo(() => routeNumbers(order), [order]);

  // In the address, so coming back to the page finds it there. Held back while typing: browsers limit how often it can change.
  const listQuery = listFiltersToQuery(filters);
  useEffect(() => {
    const t = setTimeout(() => replaceListQuery(listQuery), 250);
    return () => clearTimeout(t);
  }, [listQuery]);
  useRestoreListScroll();
  const onListClick = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest('a[href^="/countries/"]')) return;
    replaceListQuery(listQuery);
    rememberListSpot();
  };

  // Route order is the only order a drag can change, and only one trip's.
  const draggable = view === "grid" && singleTrip && sort === "route";
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const next = arrayMove(order, order.findIndex((c) => c.id === e.active.id), order.findIndex((c) => c.id === e.over!.id));
    setOrder(next);
    start(async () => {
      const res = await reorderCountries(next.map((c) => c.id));
      if (!res.ok) toast.error(res.error);
    });
  };

  const closeTool = (open: boolean) => {
    if (!open) setTool(null);
  };
  // With every trip in view, the tools start on the one being filtered to.
  const toolTripId = !singleTrip && tripFilter !== "all" ? tripFilter : (ws.activeTripId ?? trips[0]?.id ?? null);

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: countries.length };
    countries.forEach((c) => (m[c.display] = (m[c.display] ?? 0) + 1));
    m.missingDates = countries.filter(isMissingDates).length;
    m.missingItinerary = countries.filter((c) => isMissingItinerary(stats[c.id])).length;
    return m;
  }, [countries, stats]);

  return (
    <PageTransition>
      <PageHeader
        eyebrow={tx("countries.tabs.plan")}
        title={tx("common.countries")}
        description={countries.length ? (singleTrip ? tx("countries.countOnRoute", { count: countries.length }) : tx("countries.countAcrossTrips", { count: countries.length })) : tx("countries.subtitle")}
        actions={
          <>
            {countries.length > 0 && (
              <>
                <Button variant="secondary" onClick={() => setTool("covers")}>
                  <Images /> {tx("countries.manageCovers")}
                </Button>
                <Button variant="secondary" onClick={() => setTool("shift")}>
                  <CalendarClock /> {tx("countries.shiftDates")}
                </Button>
                <Button variant="secondary" onClick={() => setTool("reorder")}>
                  <ListOrdered /> {tx("countries.reorderRoute")}
                </Button>
              </>
            )}
            <Button onClick={() => ws.openQuickAdd("country")}>
              <Plus /> {tx("countries.addDialog.title")}
            </Button>
          </>
        }
      />
      {tool === "reorder" && <RoutePasteDialog countries={toolCountries} trips={trips} initialTripId={toolTripId} onOpenChange={closeTool} />}
      {tool === "shift" && toolTripId && <DateShiftDialog tripId={toolTripId} trips={singleTrip ? undefined : trips} onOpenChange={closeTool} />}
      {tool === "covers" && <ManageCoversDialog tab="country" tripIds={trips.map((t) => t.id)} onOpenChange={closeTool} />}
      {!countries.length ? (
        <EmptyState
          icon={Flag}
          title={tx("countries.emptyTitle")}
          description={tx("countries.emptyDescription")}
          action={
            <Button onClick={() => ws.openQuickAdd("country")}>
              <Plus /> {tx("countries.addDialog.title")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input value={query} onChange={(e) => set({ query: e.target.value })} placeholder={tx("entry.table.searchCountries")} className="pl-9" aria-label={tx("entry.table.searchCountries")} />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <ScopeToggle storageKey={SCOPE_KEY} value={scope} hasTrip={Boolean(tripId)} label={tx("countries.scopeLabel")} allLabel={tx("entry.table.allTrips")} className="col-span-2 self-center" />
                <NativeSelect value={continent} onChange={(e) => set({ continent: e.target.value })} aria-label={tx("entry.table.continent")} className="sm:w-40">
                  <option value="all">{tx("entry.table.allContinents")}</option>
                  {continents.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </NativeSelect>
                {!singleTrip && trips.length > 1 && (
                  <NativeSelect value={tripFilter} onChange={(e) => set({ trip: e.target.value })} aria-label={tx("entry.table.trip")} className="sm:w-44">
                    <option value="all">{tx("entry.table.allTrips")}</option>
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <NativeSelect value={sort} onChange={(e) => set({ sort: e.target.value as ListSort })} aria-label={tx("countries.sort")} className="sm:w-40">
                  <option value="route">{tx("countries.sortRoute")}</option>
                  <option value="date">{tx("countries.sortArrival")}</option>
                  <option value="name">{tx("common.name")}</option>
                </NativeSelect>
                <Segmented
                  value={view}
                  onChange={(v) => set({ view: v })}
                  className="justify-self-start"
                  options={[
                    { value: "grid", label: tx("countries.covers"), icon: <LayoutGrid /> },
                    { value: "list", label: tx("common.viewList"), icon: <List /> },
                  ]}
                />
              </div>
            </div>
            <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
              {STATUSES.map((s) => (
                <FilterChip key={s} active={status === s} onClick={() => set({ status: s })}>
                  {s !== "all" && <span className="size-2 rounded-full" style={{ background: GEO_STATUS_META[s].color }} />}
                  {s === "all" ? tx("common.all") : GEO_STATUS_META[s].label}
                  <span className="num text-xs opacity-60">{counts[s] ?? 0}</span>
                </FilterChip>
              ))}
              <span aria-hidden className="my-1 w-px shrink-0 bg-border" />
              <FilterChip active={missingDates} onClick={() => set({ missingDates: !missingDates })}>
                <CalendarX2 /> {tx("countries.missingDates")}
                <span className="num text-xs opacity-60">{counts.missingDates}</span>
              </FilterChip>
              <FilterChip active={missingItinerary} onClick={() => set({ missingItinerary: !missingItinerary })}>
                <ListX /> {tx("countries.missingItinerary")}
                <span className="num text-xs opacity-60">{counts.missingItinerary}</span>
              </FilterChip>
            </div>
          </div>
          <div onClickCapture={onListClick}>
          {!filtered.length ? (
            <EmptyState compact icon={Search} title={tx("common.noMatches")} description={tx("countries.noMatchHint")} />
          ) : view === "list" ? (
            <CountriesList countries={filtered} numbers={numbers} cityCounts={Object.fromEntries(filtered.map((c) => [c.id, cityCountFor(c)]))} stats={stats} showTrip={!singleTrip} />
          ) : (
            <DndContext id="route-dnd" sensors={sensors} accessibility={{ screenReaderInstructions: { draggable: "To move this country, press Space. Use the arrow keys to move it, Space to drop it, or Escape to cancel." } }} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={filtered.map((c) => c.id)} strategy={rectSortingStrategy}>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((c) => (
                    <SortableCard key={c.id} c={c} cityCount={cityCountFor(c)} dayCount={stats[c.id]?.days ?? 0} showTrip={!singleTrip} draggable={draggable} stats={cardFor(c)} currency={currency} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
          </div>
          {draggable && filtered.length > 1 && (
            <p className="mt-4 text-center text-xs text-muted">
              {tx("countries.dragHint")}
            </p>
          )}
        </>
      )}
    </PageTransition>
  );
}
