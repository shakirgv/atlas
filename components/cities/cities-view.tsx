"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronDown, Images, LayoutGrid, List, Map as MapIcon, Plus, Search } from "lucide-react";
import type { CityVM } from "@/lib/data";
import type { DisplayStatus } from "@/lib/types";
import { GEO_STATUS_META } from "@/lib/status";
import { cn } from "@/lib/utils";
import { fmtRangeCompact } from "@/lib/dates";
import { daysNightsText } from "@/lib/stay";
import { cityRange, miniRoute, statusCounts, type CityCardInfo } from "@/lib/city-list";
import { useOpenSections, useViewParam } from "@/hooks/use-open-sections";
import { CityCard } from "@/components/cards/cards";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { MapView } from "@/components/map/map";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { FilterChip, Segmented } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import { ManageCoversDialog } from "@/components/cover/manage-covers-dialog";
import { CitiesList } from "./cities-list";

const VIEWS = ["grid", "list", "map"] as const;
const STATUSES = ["ongoing", "planned", "visited", "wishlist"] as const;

/** Under a country's name: the stop's dates, its days and nights, and the cities in order. */
function GroupMeta({ cities }: { cities: CityVM[] }) {
  const { start, end } = cityRange(cities);
  const route = miniRoute(cities.map((c) => c.name));
  const dates = start && end ? `${fmtRangeCompact(start, end)} · ${daysNightsText(start, end)}` : null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs font-normal text-muted" data-testid="group-meta">
      {dates && <span className="num shrink-0">{dates}</span>}
      {cities.length > 1 && (
        <span className="min-w-0 truncate" title={cities.map((c) => c.name).join(" → ")}>
          {route.text}
          {route.more > 0 && <span className="num"> +{route.more}</span>}
        </span>
      )}
    </span>
  );
}

export function CitiesView({
  cities,
  countries,
  placeCounts,
  dayCounts,
  info = {},
  currency = "USD",
}: {
  cities: CityVM[];
  countries: { id: string; name: string; flag: string }[];
  placeCounts: Record<string, number>;
  dayCounts: Record<string, number>;
  info?: Record<string, CityCardInfo>;
  currency?: string;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("all");
  const [status, setStatus] = useState<DisplayStatus | "all">("all");
  const [view, setView] = useViewParam(VIEWS);
  const [coversOpen, setCoversOpen] = useState(false);
  const { open, toggle } = useOpenSections();
  // Searching or picking one country already asks to see those cities, so their headers stay open.
  const revealed = Boolean(query) || country !== "all";
  // The chips count what the country and search leave, so the numbers add up to what the list shows.
  const inScope = useMemo(() => cities.filter((c) => (country === "all" || c.trip_country_id === country) && (!query || c.name.toLowerCase().includes(query.toLowerCase()))), [cities, country, query]);
  const counts = useMemo(() => statusCounts(inScope, STATUSES), [inScope]);
  const filtered = useMemo(() => inScope.filter((c) => status === "all" || c.display === status), [inScope, status]);
  const grouped = useMemo(() => countries.map((c) => ({ ...c, cities: filtered.filter((x) => x.trip_country_id === c.id) })).filter((g) => g.cities.length), [countries, filtered]);

  return (
    <PageTransition>
      <PageHeader
        eyebrow={tx("nav.groupPlan")}
        title={tx("common.cities")}
        description={cities.length ? tx("cities.citiesView.pinnedAcross", { cities: tr("units.cities", { count: cities.length }), countries: tr("units.countries", { count: countries.length }) }) : tx("cities.subtitle")}
        actions={
          <>
            {cities.length > 0 && (
              <Button variant="secondary" onClick={() => setCoversOpen(true)}>
                <Images /> {tx("countries.manageCovers")}
              </Button>
            )}
            <Button onClick={() => ws.openQuickAdd("city")}>
              <Plus /> {tx("cities.addDialog.title")}
            </Button>
          </>
        }
      />
      {coversOpen && <ManageCoversDialog tab="city" tripIds={ws.isAll ? ws.trips.map((t) => t.id) : ws.activeTripId ? [ws.activeTripId] : []} onOpenChange={setCoversOpen} />}
      {!cities.length ? (
        <EmptyState
          icon={Building2}
          title={countries.length ? tx("cities.emptyTitle") : tx("cities.emptyNeedCountry")}
          description={countries.length ? tx("cities.emptyDescription") : tx("cities.emptyNeedCountryDescription")}
          action={
            <Button onClick={() => ws.openQuickAdd(countries.length ? "city" : "country")}>
              <Plus /> {countries.length ? tx("cities.addDialog.title") : tx("common.addCountries")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("common.searchCities")} className="ps-9" aria-label={tx("common.searchCities")} />
            </div>
            <div className="flex gap-2">
              <NativeSelect value={country} onChange={(e) => setCountry(e.target.value)} aria-label={tx("common.country")} className="flex-1 sm:w-48">
                <option value="all">{tx("common.allCountries")}</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </NativeSelect>
              <Segmented value={view} onChange={setView} options={[{ value: "grid", label: tx("common.viewGrid"), icon: <LayoutGrid /> }, { value: "list", label: tx("cities.detail.list"), icon: <List /> }, { value: "map", label: tx("cities.detail.map"), icon: <MapIcon /> }]} />
            </div>
          </div>
          <div className="scrollbar-none -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            {(["all", ...STATUSES] as const).map((s) => (
              <FilterChip key={s} active={status === s} onClick={() => setStatus(s)} aria-label={`${s === "all" ? tx("common.all") : GEO_STATUS_META[s].label} ${counts[s]}`}>
                {s !== "all" && <span className="size-2 rounded-full" style={{ background: GEO_STATUS_META[s].color }} />}
                {s === "all" ? tx("cities.list.all") : GEO_STATUS_META[s].label} <span className="num opacity-70">{counts[s]}</span>
              </FilterChip>
            ))}
          </div>
          {view === "map" ? (
            <MapView
              className="h-[60vh] min-h-96 rounded-[16px] border border-border"
              markers={filtered.filter((c) => c.lat != null && c.lng != null).map((c) => ({ id: c.id, lat: c.lat!, lng: c.lng!, label: `${c.flag} ${c.name}`, color: GEO_STATUS_META[c.display].color, glyph: "" }))}
              onMarkerClick={(id) => router.push(`/cities/${id}`)}
              emptyLabel={tx("cities.noCoordinates")}
            />
          ) : grouped.length ? (
            <div className="flex flex-col gap-3">
              {grouped.map((g) => {
                const isOpen = revealed || open.has(g.id);
                return (
                  <section key={g.id} aria-label={g.name}>
                    <h2>
                      <button type="button" onClick={() => toggle(g.id)} disabled={revealed} aria-expanded={isOpen} className="card flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start text-xl font-semibold transition-colors enabled:hover:bg-ink/[0.03]">
                        <span className="text-2xl">{g.flag}</span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate">{g.name}</span>
                          <GroupMeta cities={g.cities} />
                        </span>
                        <span className="num text-sm font-normal text-muted">{g.cities.length}</span>
                        {!revealed && <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", isOpen && "rotate-180")} />}
                      </button>
                    </h2>
                    {isOpen &&
                      (view === "list" ? (
                        <div className="pb-2 pt-3">
                          <CitiesList cities={g.cities} placeCounts={placeCounts} dayCounts={dayCounts} />
                        </div>
                      ) : (
                        <div className="grid gap-5 pb-5 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                          {g.cities.map((c) => (
                            <CityCard key={c.id} c={c} placeCount={placeCounts[c.id] ?? 0} dayCount={dayCounts[c.id] ?? 0} info={info[c.id]} currency={currency} />
                          ))}
                        </div>
                      ))}
                  </section>
                );
              })}
            </div>
          ) : (
            <EmptyState compact icon={Search} title={tx("common.noMatches")} description={tx("cities.tryFilter")} />
          )}
        </>
      )}
    </PageTransition>
  );
}
