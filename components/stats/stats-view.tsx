"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CalendarDays, Earth, Flag, Globe2, Library, MapPin, Plane, Share2, Sparkles, Wallet } from "lucide-react";
import type { RecapYear } from "@/lib/recap";
import { countryStates, type StatusEntry } from "@/lib/map-status";
import { formatMoney } from "@/lib/money";
import { buildModel, calendar, computeStats, statsYears, timeline, type StatsInput, type YearFilter } from "@/lib/stats";
import { badgeStates } from "@/lib/badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { CountUp, PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import { StatTile } from "@/components/common/stat-tile";
import { StaticMap } from "@/components/map/static-map";
import { Ring } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/misc";
import { ContinentsCard, DistanceCard, ExtremesCard, RecordsCard, SpendingCard } from "./stats-cards";
import { CalendarHeatmap, TripsTimeline } from "./stats-charts";
import { AchievementsCard } from "./stats-collection";
import { FoodCard } from "./food-card";
import { ShareStatsDialog } from "./share-stats-dialog";
import { useYearParam, YearFilterControl } from "./year-filter";
import { planningPrefs } from "@/lib/format";

export function StatsView({ input, initialYear, hasTrips, recapYears = [], tabs }: { input: StatsInput; initialYear: YearFilter; hasTrips: boolean; recapYears?: RecapYear[]; tabs?: React.ReactNode }) {
  const tx = useTranslations();
  const model = useMemo(() => buildModel(input), [input]);
  const years = useMemo(() => statsYears(model), [model]);
  const [year, setYear] = useYearParam(initialYear);
  const [showDream, setShowDream] = useState(() => planningPrefs().showDreamTrips);
  const [sharing, setSharing] = useState(false);
  const v = useMemo(() => computeStats(model, year), [model, year]);
  const tl = useMemo(() => timeline(model), [model]);
  const cal = useMemo(() => calendar(model, year), [model, year]);
  const badges = useMemo(() => badgeStates(model, year), [model, year]);
  const states = useMemo(() => {
    // Shared status helper: completed → Visited, planned → Planned, dream trips → Dream (hidden unless switched on).
    const entries: StatusEntry[] = [
      ...v.countries.visitedCodes.map((code) => ({ tripId: "done", tripCountryId: `v-${code}`, code, status: "visited", arrive: null, depart: null })),
      ...v.countries.plannedCodes.map((code) => ({ tripId: "next", tripCountryId: `p-${code}`, code, status: "planned", arrive: null, depart: null })),
      ...input.stays.filter((s) => model.phaseOf.get(s.tripId) === "dream").map((s) => ({ tripId: s.tripId, tripCountryId: s.id, code: s.code, status: "planned", arrive: null, depart: null })),
    ];
    const dreamTrips = new Set(input.trips.filter((t) => model.phaseOf.get(t.id) === "dream").map((t) => t.id));
    return countryStates(entries, { dreamTrips });
  }, [v, input, model]);
  const hasDream = input.trips.some((t) => model.phaseOf.get(t.id) === "dream");

  const money = (n: number) => formatMoney(n, input.currency);
  const yearLabel = year === "all" ? tr("common.allTime") : String(year);

  if (!hasTrips) {
    return (
      <PageTransition>
        <PageHeader eyebrow={tx("stats.tabs.overview")} title={tx("nav.travelStats")} />
        {tabs}
        <EmptyState icon={Earth} title={tx("stats.emptyTitle")} description={tx("stats.emptyDescription")} />
      </PageTransition>
    );
  }

  const c = v.countries;
  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow={tx("stats.tabs.overview")}
        title={tx("nav.travelStats")}
        description={year === "all" ? tx("stats.subtitleLifetime") : tx("stats.subtitleYear", { year })}
        actions={
          <Button variant="secondary" onClick={() => setSharing(true)}>
            <Share2 /> {tx("stats.shareStats")}
          </Button>
        }
      />
      {tabs}
      <div className="flex flex-wrap items-center gap-2">
        <YearFilterControl years={years} value={year} onChange={setYear} />
        {(() => {
          // Only years with a story get the link; "All time" opens the latest one.
          const target = year === "all" ? recapYears[0] : recapYears.find((r) => r.year === year);
          return target ? (
            <Button variant="ghost" size="sm" asChild className="h-9">
              <Link href={year === "all" ? "/recap" : `/recap/${target.year}`}>
                <Sparkles className="!size-3.5 text-accent" /> {tx("stats.viewRecap")}
              </Link>
            </Button>
          ) : null;
        })()}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card relative overflow-hidden lg:col-span-8" aria-label={tx("stats.countriesMap")}>
          <div className="absolute left-5 top-5 z-10">
            <p className="eyebrow">{tx("stats.countriesVisited")}</p>
            <p className="font-display text-[48px] font-semibold leading-none">
              <CountUp value={c.visited} />
              <span className="text-2xl text-muted"> / 195</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              {tx("stats.plannedCount", { count: c.planned })}{c.territories ? ` · +${tr("units.territories", { count: c.territories })}` : ""}
            </p>
          </div>
          {hasDream && (
            <label className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full bg-surface/90 px-3 py-1.5 text-xs text-muted backdrop-blur">
              {tx("stats.dreamTrips")} <Switch checked={showDream} onCheckedChange={setShowDream} aria-label={tx("stats.showDreams")} />
            </label>
          )}
          <div className="bg-ocean pt-24 sm:pt-16">
            <StaticMap label={tx("map.worldLabel")} states={states} layers={{ dream: showDream }} className="h-[240px] sm:h-[340px]" />
          </div>
          <div className="flex flex-wrap gap-3 px-5 py-3 text-xs text-muted">
            <Legend color="var(--visited)" label={tx("collections.statuses.visited")} />
            <Legend color="var(--planned)" label={tx("stats.planned")} />
            {showDream && <Legend color="var(--dream)" label={tx("enums.geoStatus.dream")} faint />}
          </div>
        </section>
        <section className="card flex flex-col items-center justify-center gap-3 p-6 text-center lg:col-span-4" aria-label={tx("stats.shareOfWorld")}>
          <div className="relative">
            <Ring value={c.worldPct / 100} size={160} stroke={14} color="var(--accent)" />
            <div className="absolute inset-0 grid place-items-center">
              <div>
                <CountUp value={c.worldPct} format={(n) => `${n.toFixed(1)}%`} className="num font-display text-[34px] font-semibold" />
                <p className="text-xs text-muted">{tx("stats.ofTheWorld")}</p>
              </div>
            </div>
          </div>
          <p className="text-sm text-muted">
            {tx("stats.worldSummary", { countries: c.visited, continents: v.continentsVisited })}
          </p>
          <p className="rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent">
            {v.milestone ? tx("stats.statsView.nextGoalGo", { countries: tr("units.countries", { count: v.milestone.target }), toGo: v.milestone.toGo }) : tx("stats.everyCountry")}
          </p>
        </section>
      </div>

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem><StatTile className="h-full" icon={Flag} label={tx("achievements.groups.countries")} value={c.visited} suffix="/ 195" sub={tx("stats.plannedCount", { count: c.planned })} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Globe2} label={tx("stats.continents")} value={v.continentsVisited} suffix={tx("stats.ofSeven")} sub={`${v.continents.filter((x) => !x.visited.length && !x.territoriesVisited.length && x.planned.length).length} more planned`} /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Building2} label={tx("stats.citiesVisited")} value={v.cities.visited} sub={tx("stats.plannedCount", { count: v.cities.planned })} tone="var(--wishlist)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={MapPin} label={tx("stats.placesVisited")} value={v.places.visited} sub={tx("stats.plannedCount", { count: v.places.planned })} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={CalendarDays} label={tx("stats.daysOnRoad")} value={v.days.completed} sub={tx("stats.plannedCount", { count: v.days.planned })} tone="var(--planned)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Plane} label={tx("stats.trips")} value={v.trips.completed} sub={tx("stats.plannedCount", { count: v.trips.planned })} tone="var(--wishlist)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Wallet} label={tx("stats.totalSpent")} value={v.spending.total} format={money} sub={v.spending.planned ? tx("stats.plannedCount", { count: money(v.spending.planned) }) : tx("stats.nothingPlanned")} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Wallet} label={tx("stats.spendPerDay")} value={v.spending.perDay} format={money} sub={tx("stats.perDayAverage")} tone="var(--accent)" /></StaggerItem>
      </Stagger>

      <TripsTimeline data={tl} selected={year} />

      <div className="grid gap-4 lg:grid-cols-3">
        <RecordsCard records={v.records} />
        <ContinentsCard rows={v.continents} />
        <DistanceCard distance={v.distance} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ExtremesCard extremes={v.extremes} />
        <SpendingCard spending={v.spending} currency={input.currency} />
      </div>

      <CalendarHeatmap cal={cal} yearLabel={yearLabel} />
      <FoodCard dishes={input.food ?? []} year={year} />
      <AchievementsCard badges={badges} year={year} yearLabel={yearLabel} />
      <Link href="/stats?tab=collections" className="card flex items-center gap-3 p-5 transition-colors hover:border-ink/30">
        <Library className="size-5 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{tx("stats.tabs.collections")}</span>
          <span className="block text-sm text-muted">{tx("stats.collectionsLink.description")}</span>
        </span>
        <span className="text-sm font-medium text-accent">{tx("stats.collectionsLink.open")}</span>
      </Link>

      {sharing && <ShareStatsDialog onOpenChange={setSharing} view={v} badges={badges} states={states} yearLabel={yearLabel} />}
    </PageTransition>
  );
}

function Legend({ color, label, faint }: { color: string; label: string; faint?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: `color-mix(in srgb, ${color} ${faint ? 20 : 40}%, var(--land))`, outline: `1px solid ${color}` }} />
      {label}
    </span>
  );
}
