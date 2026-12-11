"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CalendarDays, Earth, Flag, Globe2, Library, MapPin, Plane, Share2, Sparkles, Wallet } from "lucide-react";
import type { RecapYear } from "@/lib/recap";
import { countryStates, type StatusEntry } from "@/lib/map-status";
import { formatMoney } from "@/lib/money";
import { buildModel, calendar, computeStats, statsYears, timeline, type StatsInput, type YearFilter } from "@/lib/stats";
import { badgeStates } from "@/lib/badges";
import { pluralize } from "@/lib/utils";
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
  const yearLabel = year === "all" ? "All time" : String(year);

  if (!hasTrips) {
    return (
      <PageTransition>
        <PageHeader eyebrow="Overview" title="Travel Stats" />
        {tabs}
        <EmptyState icon={Earth} title="Your stats start with the first trip" description="Add a trip with dates. Once it's over, its countries, cities and days count here." />
      </PageTransition>
    );
  }

  const c = v.countries;
  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Overview"
        title="Travel Stats"
        description={year === "all" ? "Lifetime numbers from completed trips. Dream trips stay out." : `Your ${year} in numbers. Dream trips stay out.`}
        actions={
          <Button variant="secondary" onClick={() => setSharing(true)}>
            <Share2 /> Share stats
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
                <Sparkles className="!size-3.5 text-accent" /> View recap
              </Link>
            </Button>
          ) : null;
        })()}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card relative overflow-hidden lg:col-span-8" aria-label="Countries map">
          <div className="absolute left-5 top-5 z-10">
            <p className="eyebrow">Countries visited</p>
            <p className="font-display text-[48px] font-semibold leading-none">
              <CountUp value={c.visited} />
              <span className="text-2xl text-muted"> / 195</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              {c.planned} planned{c.territories ? ` · +${pluralize(c.territories, "territory", "territories")}` : ""}
            </p>
          </div>
          {hasDream && (
            <label className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full bg-surface/90 px-3 py-1.5 text-xs text-muted backdrop-blur">
              Dream trips <Switch checked={showDream} onCheckedChange={setShowDream} aria-label="Show dream trips on the map" />
            </label>
          )}
          <div className="bg-ocean pt-24 sm:pt-16">
            <StaticMap label="World map of your countries" states={states} layers={{ dream: showDream }} className="h-[240px] sm:h-[340px]" />
          </div>
          <div className="flex flex-wrap gap-3 px-5 py-3 text-xs text-muted">
            <Legend color="var(--visited)" label="Visited" />
            <Legend color="var(--planned)" label="Planned" />
            {showDream && <Legend color="var(--dream)" label="Dream" faint />}
          </div>
        </section>
        <section className="card flex flex-col items-center justify-center gap-3 p-6 text-center lg:col-span-4" aria-label="Share of the world">
          <div className="relative">
            <Ring value={c.worldPct / 100} size={160} stroke={14} color="var(--accent)" />
            <div className="absolute inset-0 grid place-items-center">
              <div>
                <CountUp value={c.worldPct} format={(n) => `${n.toFixed(1)}%`} className="num font-display text-[34px] font-semibold" />
                <p className="text-xs text-muted">of the world</p>
              </div>
            </div>
          </div>
          <p className="text-sm text-muted">
            {c.visited} of 195 countries · {v.continentsVisited} of 7 continents
          </p>
          <p className="rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent">
            {v.milestone ? `Next goal: ${pluralize(v.milestone.target, "country", "countries")} · ${v.milestone.toGo} to go` : "Every country visited!"}
          </p>
        </section>
      </div>

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem><StatTile className="h-full" icon={Flag} label="Countries" value={c.visited} suffix="/ 195" sub={`${c.planned} planned`} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Globe2} label="Continents" value={v.continentsVisited} suffix="of 7" sub={`${v.continents.filter((x) => !x.visited.length && !x.territoriesVisited.length && x.planned.length).length} more planned`} /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Building2} label="Cities visited" value={v.cities.visited} sub={`${v.cities.planned} planned`} tone="var(--wishlist)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={MapPin} label="Places visited" value={v.places.visited} sub={`${v.places.planned} planned`} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={CalendarDays} label="Days on the road" value={v.days.completed} sub={`${v.days.planned} planned`} tone="var(--planned)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Plane} label="Trips" value={v.trips.completed} sub={`${v.trips.planned} planned`} tone="var(--wishlist)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Wallet} label="Total spent" value={v.spending.total} format={money} sub={v.spending.planned ? `${money(v.spending.planned)} planned` : "nothing planned"} tone="var(--visited)" /></StaggerItem>
        <StaggerItem><StatTile className="h-full" icon={Wallet} label="Spend per day" value={v.spending.perDay} format={money} sub="per day avg" tone="var(--accent)" /></StaggerItem>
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
          <span className="block font-semibold">Collections</span>
          <span className="block text-sm text-muted">Your flags, UNESCO World Heritage sites, capitals, the Seven Wonders and your own lists.</span>
        </span>
        <span className="text-sm font-medium text-accent">Open →</span>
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
