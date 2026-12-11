"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { restorePlaceMustSee, setPlacesMustSee } from "@/actions/places";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, CalendarX2, ChevronDown, ImageOff, Images, CheckSquare, Heart, LayoutGrid, ListFilter, Map as MapIcon, MapPin, MapPinOff, Plus, Search, Table2, Ticket, Upload, X } from "lucide-react";
import type { PlaceVM } from "@/lib/data";
import { PLACE_STATUSES, type PhotoView, type PlaceCategory, type PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_STATUS_META } from "@/lib/status";
import { findDuplicatePlaces, type PlaceLinks } from "@/lib/place-duplicates";
import {
  citiesInCountry,
  DEFAULT_PLACE_FILTERS,
  filterPlaceList,
  groupPlacesByCountry,
  hasPin,
  mergePlaceFilters,
  moreFilterCounts,
  categoryCounts,
  chipCategories,
  daysForPlace,
  PAGE_SIZE,
  pageOf,
  selectionRange,
  sortPlaces,
  toggleId,
  parsePlaceFilters,
  withCountry,
  type PlaceListFilters,
  type PlaceSort,
} from "@/lib/place-list";
import { cn } from "@/lib/utils";

import { useSchedulePlace } from "@/components/cities/use-schedule-place";
import type { DayOption } from "@/lib/city-page";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { ImportDialog } from "./import-dialog";
import { BulkBar, type BulkDay } from "./bulk-bar";
import type { CardSize } from "./place-card";
import { useOpenSections } from "@/hooks/use-open-sections";
import { usePlaceMoney } from "@/hooks/use-place-money";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import { PlaceStatusChip } from "@/components/common/status-chip";
import { ManageCoversDialog } from "@/components/cover/manage-covers-dialog";
import { PlaceDialog } from "@/components/forms/place-dialog";
import { MapView } from "@/components/map/map";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox, FilterChip, Segmented } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useWorkspace } from "@/components/shell/workspace";
import { DuplicateReview } from "./duplicate-review";
import type { PlaceDayRef } from "@/lib/place-status";
import { CostText } from "./place-bits";
import { PlaceCard } from "./place-card";
import { MarkVisitedButton, PlaceThumb } from "./place-row";
import { PlaceDrawerContent, type PlaceDayOption, type PlaceStop } from "./place-drawer";
import { compareText } from "@/lib/format";

type TableSortKey = "name" | "cost";

type CityRef = { id: string; name: string; flag: string; trip_country_id: string };

const MORE_FILTERS = [
  { key: "notInItinerary", get label() { return tr("places.notInItinerary"); }, icon: CalendarX2 },
  { key: "missingPin", get label() { return tr("places.missingPin"); }, icon: MapPinOff },
  { key: "missingCover", get label() { return tr("places.missingCover"); }, icon: ImageOff },
  { key: "ticketsToBook", get label() { return tr("places.card.ticketNotBooked"); }, icon: Ticket },
  { key: "mustSee", get label() { return tr("places.dialog.mustSee"); }, icon: Heart },
] as const;

export function PlacesView({
  places,
  countries,
  cities,
  schedule,
  today,
  dayRows,
  slotItems,
  links,
  open,
  openPhotos,
  openAttribution,
  openStops,
  openDays,
  openCountry,
}: {
  places: PlaceVM[];
  countries: { id: string; name: string; flag: string }[];
  cities: CityRef[];
  schedule: Record<string, PlaceDayRef[]>;
  today: string;
  /** Every itinerary day in view, for Add to day. */
  dayRows: BulkDay[];
  /** Start and end times of the stops, so a new stop lands after the day's others. */
  slotItems: { day_id: string; start_time: string | null; end_time: string | null }[];
  links: Record<string, PlaceLinks>;
  open: PlaceVM | null;
  openPhotos: PhotoView[];
  openAttribution: string | null;
  openStops: PlaceStop[];
  openDays: PlaceDayOption[];
  openCountry: { id: string; name: string } | null;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const money = usePlaceMoney();
  const [tableSort, setTableSort] = useState<{ key: TableSortKey | null; dir: "asc" | "desc" }>({ key: null, dir: "asc" });
  const router = useRouter();
  const params = useSearchParams();
  const [filters, setFilters] = useState<PlaceListFilters>(() => parsePlaceFilters(params, { countryIds: countries.map((c) => c.id), cities }));
  const set = (patch: Partial<PlaceListFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const { query, country, city, category, status, view } = filters;
  const [editing, setEditing] = useState<PlaceVM | null>(null);
  const [editSection, setEditSection] = useState<"visit" | null>(null);
  const [coversOpen, setCoversOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // In the address, so switching between Cards, Table and Map, opening a place, or coming back keeps them.
  // Held back while typing: browsers limit how often the address can change.
  const filterQuery = mergePlaceFilters("", filters);
  useEffect(() => {
    const t = setTimeout(() => {
      const next = mergePlaceFilters(window.location.search, filters);
      const href = `${window.location.pathname}${next ? `?${next}` : ""}`;
      if (href !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, "", href);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterQuery]);

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(mergePlaceFilters(window.location.search, filters));
    if (id) next.set("open", id);
    else next.delete("open");
    router.push(`${window.location.pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const scheduled = useMemo(() => new Set(Object.keys(schedule)), [schedule]);
  const ctx = useMemo(() => ({ cities, scheduled }), [cities, scheduled]);
  const filtered = useMemo(() => sortPlaces(filterPlaceList(places, filters, ctx), filters.sort), [places, filters, ctx]);
  const counts = useMemo(() => moreFilterCounts(places, filters, ctx), [places, filters, ctx]);
  const cityOptions = citiesInCountry(cities, country);
  const scoped = useMemo(() => filterPlaceList(places, { ...DEFAULT_PLACE_FILTERS, country, city }, ctx), [places, country, city, ctx]);
  // Every category, in one fixed order, each with how many places the current scope holds.
  const catCounts = useMemo(() => categoryCounts(places, filters, ctx), [places, filters, ctx]);
  const chips = chipCategories(catCounts, category);
  const duplicates = useMemo(() => findDuplicatePlaces(scoped), [scoped]);
  const moreActive = MORE_FILTERS.filter((m) => filters[m.key]);
  const anyFilter = mergePlaceFilters("", { ...filters, view: "grid" }) !== "";
  const pinnedCount = filtered.filter(hasPin).length;
  const unpinned = filtered.length - pinnedCount;
  // Long lists fold under their countries. Searching or picking a country or city already says what to show, so those open.
  const groups = useMemo(() => groupPlacesByCountry(filtered, countries, cities), [filtered, countries, cities]);
  const { open: openCountries, toggle: toggleCountry, setAll: setAllOpen } = useOpenSections(null, "countries");
  const [cityPick, setCityPick] = useState<Record<string, string>>({});
  const revealed = Boolean(query.trim()) || country !== "all" || city !== "all" || groups.length === 1;
  const allOpen = groups.every((g) => openCountries.has(g.country.id));
  const coverTripIds = ws.isAll ? ws.trips.map((t) => t.id) : ws.activeTripId ? [ws.activeTripId] : [];


  // Grid size: M (the full card) or S (small photo, title, city and schedule). Remembered on this device.
  const [size, setSize] = useStoredChoice<CardSize>("atlas:places-grid-size", ["m", "s"]);
  const dayOptionsAll: DayOption[] = useMemo(() => dayRows.map((d) => ({ id: d.id, dayNumber: d.day_number, date: d.date, label: tx("places.drawer.dayLabel", { number: d.day_number }) })), [dayRows]);
  const { schedule: scheduleOnDay } = useSchedulePlace(slotItems, dayOptionsAll);

  // Select mode: click toggles, shift-click takes a range, ctrl/cmd-click starts selecting from anywhere.
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  // How many of each group's places are drawn; long groups grow 60 at a time.
  const [shown, setShown] = useState<Record<string, number>>({});
  const visibleIds = useMemo(
    () => groups.flatMap((g) => pageOf(city === "all" && cityPick[g.country.id] ? g.places.filter((p) => p.city_id === cityPick[g.country.id]) : g.places, shown[g.country.id] ?? PAGE_SIZE).items.map((p) => p.id)),
    [groups, shown, cityPick, city],
  );
  const selectedPlaces = useMemo(() => places.filter((p) => selected.has(p.id)), [places, selected]);
  const clearSelection = () => {
    setSelected(new Set());
    setSelectMode(false);
    anchor.current = null;
  };
  const activate = (id: string, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const multi = e.ctrlKey || e.metaKey;
    if (!selectMode && !multi && !e.shiftKey) return setOpen(id);
    setSelectMode(true);
    if (e.shiftKey && anchor.current) {
      const range = selectionRange(visibleIds, anchor.current, id);
      setSelected((cur) => new Set([...cur, ...range]));
    } else {
      setSelected((cur) => toggleId(cur, id));
      anchor.current = id;
    }
  };
  const toggleMustSee = (p: PlaceVM) =>
    void setPlacesMustSee([p.id], !p.must_see).then((res) => {
      if (!res.ok) return void toast.error(res.error);
      toast.success(p.must_see ? tx("places.mustSeeOff") : tx("places.mustSeeOn"), { action: { label: tx("common.undo"), onClick: () => void restorePlaceMustSee(res.data.previous) } });
    });

  const placeCards = (list: PlaceVM[]) => (
    <Stagger className={cn("grid gap-4", size === "s" ? "grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6" : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4")}>
      {list.map((p) => (
        <StaggerItem key={p.id}>
          <PlaceCard
            place={p}
            size={size}
            cost={money.parts(p)}
            days={schedule[p.id] ?? []}
            dayChoices={daysForPlace(dayRows, p, cities).map((d) => dayOptionsAll.find((o) => o.id === d.id)!)}
            onAddToDay={(dayId) => scheduleOnDay(p, dayId)}
            selectMode={selectMode}
            selected={selected.has(p.id)}
            onActivate={(e) => activate(p.id, e)}
            onToggleMustSee={() => toggleMustSee(p)}
          />
        </StaggerItem>
      ))}
    </Stagger>
  );

  const sortedTable = (list: PlaceVM[]) => {
    const dir = tableSort.dir === "asc" ? 1 : -1;
    if (tableSort.key === "cost") {
      // Places without a cost, or without a rate to compare it, always come last.
      const base = (p: PlaceVM) => money.parts(p)?.baseValue ?? null;
      const priced = list.filter((p) => base(p) !== null).sort((x, y) => dir * (base(x)! - base(y)!));
      return [...priced, ...list.filter((p) => base(p) === null)];
    }
    if (tableSort.key === "name") return [...list].sort((x, y) => dir * compareText(x.name, y.name));
    return list;
  };
  const sortHead = (key: TableSortKey, label: string, className = "") => (
    <th className={cn("px-4 py-3 font-medium", className)} aria-sort={tableSort.key === key ? (tableSort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-ink" onClick={() => setTableSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }))}>
        {label}
        {tableSort.key === key && (tableSort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );
  const placeTable = (list: PlaceVM[]) => (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted">
          <tr>
            {selectMode && <th className="w-10 px-4 py-3" />}
            {sortHead("name", tx("places.table.place"))}
            <th className="px-4 py-3 font-medium">{tx("places.table.city")}</th>
            <th className="px-4 py-3 font-medium">{tx("places.table.category")}</th>
            {sortHead("cost", tx("places.cost.column", { currency: ws.baseCurrency }), "text-right")}
            <th className="px-4 py-3 font-medium">{tx("places.table.rating")}</th>
            <th className="px-4 py-3 font-medium">{tx("places.table.status")}</th>
            <th className="px-4 py-3 text-right font-medium">{tx("places.table.visited")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sortedTable(list).map((p) => {
            const m = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
            const cost = money.parts(p);
            return (
              <tr key={p.id} onClick={(e) => activate(p.id, e)} className={cn("cursor-pointer hover:bg-ink/[0.03]", selected.has(p.id) && "bg-accent-soft")} aria-selected={selectMode ? selected.has(p.id) : undefined}>
                {selectMode && (
                  <td className="px-4 py-2">
                    <Checkbox checked={selected.has(p.id)} aria-label={tx("entry.table.selectCountry", { country: p.name })} tabIndex={-1} />
                  </td>
                )}
                <td className="px-4 py-2">
                  <span className="flex items-center gap-3">
                    <PlaceThumb place={p} className="size-9 rounded-lg" />
                    <span className="font-medium">{p.name}</span>
                  </span>
                </td>
                <td className="px-4 py-2 text-muted">{p.city_name}</td>
                <td className="px-4 py-2">
                  <span className="flex items-center gap-1.5">
                    <m.icon className="size-4" style={{ color: m.color }} /> {m.label}
                  </span>
                </td>
                <td className="px-4 py-2 text-right">
                  <CostText parts={cost} className="justify-end" />
                  {!cost && <span className="text-muted">—</span>}
                </td>
                <td className="num px-4 py-2">{p.status === "visited" && p.rating ? `★ ${p.rating}` : "—"}</td>
                <td className="px-4 py-2">
                  <PlaceStatusChip status={p.status as PlaceStatus} size="sm" />
                </td>
                <td className="px-4 py-2 text-right">
                  <MarkVisitedButton place={p} className="ml-auto size-8" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <PageTransition>
      <PageHeader
        eyebrow={tx("nav.groupPlan")}
        title={tx("common.places")}
        description={places.length ? tx("places.subtitleCount", { count: places.length, visited: places.filter((p) => p.status === "visited").length }) : tx("places.subtitle")}
        actions={
          <>
            {places.length > 0 && (
              <Button variant="secondary" onClick={() => setCoversOpen(true)}>
                <Images /> {tx("countries.manageCovers")}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload /> {tx("places.import.button")}
            </Button>
            <Button onClick={() => ws.openQuickAdd({ kind: "place", tripCountryId: country !== "all" ? country : undefined, cityId: city !== "all" ? city : undefined })}>
              <Plus /> {tx("common.addPlace")}
            </Button>
          </>
        }
      />
      {importOpen && <ImportDialog open onOpenChange={setImportOpen} />}
      {coversOpen && <ManageCoversDialog tab="place" tripIds={coverTripIds} onOpenChange={setCoversOpen} />}
      {!places.length ? (
        <EmptyState
          icon={MapPin}
          title={cities.length ? tx("places.emptyTitle") : tx("places.emptyNeedCity")}
          description={cities.length ? tx("places.emptyDescription") : tx("places.emptyNeedCityDescription")}
          action={
            <Button onClick={() => ws.openQuickAdd(cities.length ? { kind: "place", tripCountryId: country !== "all" ? country : undefined, cityId: city !== "all" ? city : undefined } : "city")}>
              <Plus /> {cities.length ? tx("places.form.addTitle") : tx("common.addCities")}
            </Button>
          }
        />
      ) : (
        <>
          {/* The search grows to fill the row; when the controls don't fit beside it, it takes its own row and the controls stay on one line below. */}
          <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-start">
            <div className="relative flex-1 lg:min-w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => set({ query: e.target.value })} placeholder={tx("places.form.searchPlaces")} className="pl-9" aria-label={tx("places.form.searchPlaces")} />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:min-w-0 lg:flex-initial">
              {countries.length > 1 && (
                <NativeSelect value={country} onChange={(e) => setFilters((f) => withCountry(f, e.target.value, cities))} aria-label={tx("common.country")} className="sm:w-44">
                  <option value="all">{tx("common.allCountries")}</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
              <NativeSelect value={city} onChange={(e) => set({ city: e.target.value })} aria-label={tx("places.table.city")} className="sm:w-44">
                <option value="all">{country === "all" ? tx("common.allCities") : tx("places.allCitiesIn", { country: countries.find((c) => c.id === country)?.name ?? "this country" })}</option>
                {cityOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect value={status} onChange={(e) => set({ status: e.target.value as PlaceStatus | "all" })} aria-label={tx("places.table.status")} className="sm:w-36">
                <option value="all">{tx("common.anyStatus")}</option>
                {PLACE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PLACE_STATUS_META[s].label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect value={filters.sort} onChange={(e) => set({ sort: e.target.value as PlaceSort })} aria-label={tx("places.sort.label")} className="sm:w-40">
                <option value="default">{tx("places.sort.default")}</option>
                <option value="must">{tx("places.sort.mustFirst")}</option>
              </NativeSelect>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="secondary" className="justify-start" data-testid="more-filters">
                    <ListFilter /> {tx("places.moreFilters")}
                    {moreActive.length > 0 && <span className="num rounded-full bg-accent-soft px-1.5 text-xs">{moreActive.length}</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-2">
                  <ul className="flex flex-col">
                    {MORE_FILTERS.map((m) => (
                      <li key={m.key}>
                        <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-ink/5">
                          <Checkbox checked={filters[m.key]} onCheckedChange={(v) => set({ [m.key]: v === true })} />
                          <m.icon className="size-4 text-muted" />
                          <span className="flex-1">{m.label}</span>
                          <span className="num text-xs text-muted">{counts[m.key]}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
              <Segmented
                value={view}
                onChange={(v) => set({ view: v })}
                className="col-span-2 justify-self-start"
                options={[
                  { value: "grid", label: tx("common.viewCards"), icon: <LayoutGrid /> },
                  { value: "table", label: tx("common.viewTable"), icon: <Table2 /> },
                  { value: "map", label: tx("common.viewMap"), icon: <MapIcon /> },
                ]}
              />
              {view === "grid" && (
                <Segmented
                  value={size}
                  onChange={setSize}
                  size="md"
                  className="justify-self-start"
                  options={[
                    { value: "m", label: tx("places.gridSize.medium") },
                    { value: "s", label: tx("places.gridSize.small") },
                  ]}
                />
              )}
              {view !== "map" && (
                <Button variant={selectMode ? "primary" : "secondary"} aria-pressed={selectMode} onClick={() => (selectMode ? clearSelection() : setSelectMode(true))} data-testid="select-mode">
                  <CheckSquare /> {selectMode ? tx("places.cancelSelect") : tx("places.select")}
                </Button>
              )}
            </div>
          </div>
          <div className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            <FilterChip active={category === "all"} onClick={() => set({ category: "all" })}>
              {tx("common.all")}
            </FilterChip>
            {chips.map((c) => {
              const m = PLACE_CATEGORY_META[c];
              const n = catCounts[c];
              return (
                <FilterChip key={c} active={category === c} onClick={() => set({ category: category === c ? "all" : c })} className={cn(n === 0 && category !== c && "opacity-50")}>
                  <m.icon style={{ color: category === c ? undefined : m.color }} /> {m.label} <span className="num text-xs opacity-60">{n}</span>
                </FilterChip>
              );
            })}
          </div>
          {(moreActive.length > 0 || anyFilter) && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-testid="active-filters">
              <span className="num text-muted">
                {tr("places.countOf", { shown: filtered.length, total: places.length })}
              </span>
              {moreActive.map((m) => (
                <FilterChip key={m.key} active onClick={() => set({ [m.key]: false })} aria-label={tx("places.removeFilter", { filter: m.label })}>
                  <m.icon /> {m.label} <X />
                </FilterChip>
              ))}
              {anyFilter && (
                <button type="button" className="text-[13px] text-accent" onClick={() => setFilters({ ...DEFAULT_PLACE_FILTERS, view })}>
                  {tx("common.clearFilters")}
                </button>
              )}
            </div>
          )}
          {duplicates.length > 0 && (
            <div className="mb-5">
              <DuplicateReview places={places} duplicates={duplicates} links={links} />
            </div>
          )}

          {!filtered.length ? (
            <EmptyState compact icon={Search} title={tx("common.noMatches")} description={tx("places.tryFilters")} />
          ) : view !== "map" ? (
            <div className="flex flex-col gap-3" data-testid="place-groups">
              {groups.length > 1 && !revealed && (
                <div className="flex justify-end">
                  <button type="button" className="text-[13px] text-accent" onClick={() => setAllOpen(allOpen ? [] : groups.map((g) => g.country.id))}>
                    {allOpen ? tx("places.closeAllCountries") : tx("places.openAllCountries")}
                  </button>
                </div>
              )}
              {groups.map((g) => {
                const isOpen = revealed || openCountries.has(g.country.id);
                // A city picked here narrows this country only. One that has nothing left under the filters gives way.
                const picked = city === "all" && g.cities.some((c) => c.id === cityPick[g.country.id]) ? cityPick[g.country.id]! : "all";
                const full = picked === "all" ? g.places : g.places.filter((p) => p.city_id === picked);
                const { items: list, left } = pageOf(full, shown[g.country.id] ?? PAGE_SIZE);
                const visited = g.places.filter((p) => p.status === "visited").length;
                return (
                  <section key={g.country.id} aria-label={g.country.name} data-testid="place-country">
                    <h2>
                      <button
                        type="button"
                        onClick={() => toggleCountry(g.country.id)}
                        disabled={revealed}
                        aria-expanded={isOpen}
                        aria-controls={`places-${g.country.id}`}
                        className="card flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors enabled:hover:bg-ink/[0.03]"
                      >
                        <span className="text-2xl leading-none">{g.country.flag}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xl font-semibold">{g.country.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {tr("places.groupSummary", { places: g.places.length, visited, cities: g.cities.length })}
                          </span>
                        </span>
                        {!revealed && <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", isOpen && "rotate-180")} />}
                      </button>
                    </h2>
                    {isOpen && (
                      <div id={`places-${g.country.id}`} className="flex flex-col gap-3 pb-4 pt-3">
                        {city === "all" && g.cities.length > 1 && (
                          <div role="group" aria-label={tx("places.citiesIn", { country: g.country.name })} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
                            <FilterChip active={picked === "all"} onClick={() => setCityPick((m) => ({ ...m, [g.country.id]: "all" }))}>
                              {tx("common.allCities")} <span className="num text-xs opacity-60">{g.places.length}</span>
                            </FilterChip>
                            {g.cities.map((c) => (
                              <FilterChip key={c.id} active={picked === c.id} onClick={() => setCityPick((m) => ({ ...m, [g.country.id]: c.id }))}>
                                {c.name} <span className="num text-xs opacity-60">{c.count}</span>
                              </FilterChip>
                            ))}
                          </div>
                        )}
                        {view === "grid" ? placeCards(list) : placeTable(list)}
                        {left > 0 && (
                          <Button variant="secondary" className="self-center" onClick={() => setShown((m) => ({ ...m, [g.country.id]: (m[g.country.id] ?? PAGE_SIZE) + PAGE_SIZE }))}>
                            {tx("places.showMore", { count: Math.min(left, PAGE_SIZE) })} <span className="num text-muted">{tx("places.showMoreLeft", { left })}</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {unpinned > 0 && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted" data-testid="unpinned-count">
                  <MapPinOff className="size-4 shrink-0" />
                  {unpinned === filtered.length ? tx("places.placesView.noneTheseHasCoordinates", { places: tr("units.places", { count: unpinned }) }) : `${tr("units.places", { count: unpinned })} of ${filtered.length} ${unpinned === 1 ? "has" : "have"} no coordinates and ${unpinned === 1 ? "isn't" : "aren't"} on the map.`}
                  <button type="button" className="text-accent" onClick={() => set({ missingPin: true, view: "table" })}>
                    {tx("common.show")} {unpinned === 1 ? "it" : "them"}
                  </button>
                </p>
              )}
              <MapView
                cluster
                hidePoi
                className="h-[62vh] min-h-96 rounded-[16px] border border-border"
                markers={filtered.filter(hasPin).map((p) => {
                  const m = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
                  const cost = money.parts(p);
                  return {
                    id: p.id,
                    lat: p.lat!,
                    lng: p.lng!,
                    label: p.name,
                    color: m.color,
                    glyph: p.status === "visited" ? "✓" : "",
                    popup: (
                      <div className="flex min-w-36 flex-col gap-0.5 text-sm">
                        <strong>{p.name}</strong>
                        <span className="text-xs opacity-80">
                          {m.label} · {p.city_name}
                        </span>
                        {cost && <CostText parts={cost} className="text-xs" />}
                      </div>
                    ),
                  };
                })}
                onMarkerClick={(id) => setOpen(id)}
                emptyLabel={tx("places.noPins")}
              />
            </div>
          )}
        </>
      )}
      {selectMode && selected.size > 0 && <BulkBar selected={selectedPlaces} days={dayRows} cities={cities} onClear={clearSelection} />}
      <ResponsiveSheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)} title={open?.name ?? tx("places.table.place")}>
        {open && (
          <PlaceDrawerContent
            key={open.id}
            place={open}
            photos={openPhotos}
            attribution={openAttribution}
            stops={openStops}
            days={openDays}
            country={openCountry}
            scheduleDays={schedule[open.id] ?? []}
            today={today}
            allPlaces={places}
            onOpenPlace={(id) => setOpen(id)}
            onEdit={(section) => {
              setEditing(open);
              setEditSection(section ?? null);
              setOpen(null);
            }}
            onDeleted={() => setOpen(null)}
          />
        )}
      </ResponsiveSheet>
      {editing && <PlaceDialog open onOpenChange={(o) => !o && setEditing(null)} place={editing} openSection={editSection} />}
    </PageTransition>
  );
}
