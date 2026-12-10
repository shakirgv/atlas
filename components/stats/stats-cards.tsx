"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, Clock, Globe2, Mountain, Plane, Route, Trophy, Wallet } from "lucide-react";
import { countryFlag, countryName } from "@/lib/countries";
import { formatMoney } from "@/lib/money";
import type { ContinentRow, DistanceStats, ExtremePoint, RecordSet, SpendingStats } from "@/lib/stats";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";
import { cn, pluralize } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import { CategoryDonut } from "@/components/charts/charts";
import { Progress, Segmented } from "@/components/ui/misc";
import { StaticMap } from "@/components/map/static-map";
import { UN_COUNTRIES_BY_CONTINENT } from "@/lib/continents";
import { fmtDistance } from "@/lib/format";

const nf = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });

function CardTitle({ icon: Icon, children, right }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Icon className="size-5 text-accent" /> {children}
      </h2>
      {right}
    </div>
  );
}

type Tab = "completed" | "planned";
const TABS = [
  { value: "completed" as const, label: "Completed" },
  { value: "planned" as const, label: "Planned" },
];

export function RecordsCard({ records }: { records: { completed: RecordSet; planned: RecordSet } }) {
  const [tab, setTab] = useState<Tab>("completed");
  const r = records[tab];
  const planned = tab === "planned";
  const empty = !r.longestTrip && !r.mostVisited && !r.longestStay;
  return (
    <section className="card p-5" aria-label="Records">
      <CardTitle icon={Trophy} right={<Segmented size="sm" value={tab} onChange={setTab} options={TABS} />}>
        Records
      </CardTitle>
      {empty ? (
        <p className="text-sm text-muted">{planned ? "No planned trips with dates yet." : "Your first record will appear after your first trip."}</p>
      ) : (
        <dl className="flex flex-col gap-4">
          {planned && <p className="-mt-1 text-xs font-medium uppercase tracking-wide text-planned">Planned, not yet travelled</p>}
          <Row label="Longest trip" value={r.longestTrip ? `${r.longestTrip.title} · ${pluralize(r.longestTrip.days, "day")}` : "—"} />
          <Row label="Most visited country" value={r.mostVisited ? `${countryFlag(r.mostVisited.code)} ${countryName(r.mostVisited.code)} · ${pluralize(r.mostVisited.trips, "trip")}` : "—"} />
          <Row label="Longest stay" value={r.longestStay ? `${countryFlag(r.longestStay.code)} ${countryName(r.longestStay.code)} · ${pluralize(r.longestStay.days, "day")}` : "—"} />
        </dl>
      )}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1 font-display text-lg font-semibold">{value}</dd>
    </div>
  );
}

export function ContinentsCard({ rows }: { rows: ContinentRow[] }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const reduce = useReducedMotion();
  const toggle = (name: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  return (
    <section className="card p-5" aria-label="By continent">
      <CardTitle icon={Globe2}>By continent</CardTitle>
      <ul className="flex flex-col gap-1">
        {rows.map((c) => {
          const isOpen = open.has(c.name);
          const id = `continent-${c.name.replace(/\s/g, "-")}`;
          const visited = new Set(c.visited);
          const planned = new Set(c.planned);
          return (
            <li key={c.name}>
              <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => toggle(c.name)} className="w-full rounded-lg px-1 py-1.5 text-left hover:bg-surface-2">
                <span className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-1.5 font-medium">
                    <ChevronDown className={cn("size-4 text-muted transition-transform", isOpen && "rotate-180", reduce && "transition-none")} />
                    {c.name}
                  </span>
                  <span className="num text-muted">
                    {c.total ? `${c.visited.length} / ${c.total}` : c.territoriesVisited.length ? "Visited" : "No countries"}
                    {c.territoriesVisited.length > 0 && c.total > 0 && ` · +${c.territoriesVisited.length}`}
                  </span>
                </span>
                <Progress value={c.total ? (c.visited.length / c.total) * 100 : c.territoriesVisited.length ? 100 : 0} color="var(--visited)" />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div id={id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduce ? 0 : 0.22 }} className="overflow-hidden">
                    <ul className="flex flex-wrap gap-1.5 px-1 pb-2 pt-2">
                      {[...UN_COUNTRIES_BY_CONTINENT[c.name], ...c.territoriesVisited].filter((code) => visited.has(code) || planned.has(code) || c.territoriesVisited.includes(code)).map((code) => {
                        const status = visited.has(code) || c.territoriesVisited.includes(code) ? "visited" : "planned";
                        return (
                          <li key={code} className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs", status === "visited" ? "bg-visited-soft" : "bg-planned-soft")}>
                            {countryFlag(code)} {countryName(code)}
                            <span className="sr-only">({status})</span>
                          </li>
                        );
                      })}
                      {!c.visited.length && !c.planned.length && !c.territoriesVisited.length && <li className="text-xs text-muted">Nothing here yet.</li>}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DistanceCard({ distance }: { distance: { completed: DistanceStats; planned: DistanceStats } }) {
  const d = distance.completed;
  const p = distance.planned;
  const rows: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; planned: string | null }[] = [
    { icon: Route, label: "Total distance", value: fmtDistance(d.km, { digits: 0 }), planned: p.km ? `+${fmtDistance(p.km, { digits: 0 })}` : null },
    { icon: Globe2, label: "Around the Earth", value: `${nf(d.earthLaps, 2)}×`, planned: p.km ? `+${nf(p.earthLaps, 2)}×` : null },
    { icon: Plane, label: "Flights", value: nf(d.flights), planned: p.flights ? `+${p.flights}` : null },
    { icon: Clock, label: "Hours in the air", value: `${nf(d.airHours, 1)} h`, planned: p.flights ? `+${nf(p.airHours, 1)} h` : null },
    { icon: Clock, label: "Time zones crossed", value: nf(d.timeZones), planned: p.timeZones ? `+${p.timeZones}` : null },
  ];
  return (
    <section className="card p-5" aria-label="Distance">
      <CardTitle icon={Route}>Distance</CardTitle>
      <dl className="flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0">
            <dt className="flex items-center gap-2 text-sm text-muted">
              <r.icon className="size-4" /> {r.label}
            </dt>
            <dd className="num text-right">
              <span className="font-display text-lg font-semibold">{r.value}</span>
              {r.planned && <span className="ml-2 text-xs text-muted">{r.planned} planned</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">
        {d.fromLog || p.fromLog ? (
          <>
            Great-circle legs from home through every city and back. Flights and hours in the air come from your{" "}
            <Link href="/bookings?tab=flights" className="font-medium text-accent hover:underline">
              flight log
            </Link>
            .
          </>
        ) : (
          <>
            Great-circle legs from home through every city and back. Air time: distance ÷ 800 km/h + 30 min a flight. Booked or logged flights replace this estimate in the{" "}
            <Link href="/bookings?tab=flights" className="font-medium text-accent hover:underline">
              Flights tab
            </Link>
            .
          </>
        )}
      </p>
    </section>
  );
}

const EXTREME_ICON: Record<ExtremePoint["kind"], React.ComponentType<{ className?: string }>> = { north: ArrowUpToLine, south: ArrowDownToLine, farthest: Route, highest: Mountain };

export function ExtremesCard({ extremes }: { extremes: { completed: ExtremePoint[]; planned: ExtremePoint[] } }) {
  const [tab, setTab] = useState<Tab>("completed");
  const list = extremes[tab];
  return (
    <section className="card p-5" aria-label="Extreme points">
      <CardTitle icon={ArrowUpToLine} right={<Segmented size="sm" value={tab} onChange={setTab} options={TABS} />}>
        Extreme points
      </CardTitle>
      {list.length ? (
        <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr]">
          <StaticMap
            label="Map of extreme points"
            dots={list.map((e, i) => ({ lat: e.lat, lng: e.lng, text: String(i + 1), color: tab === "planned" ? "var(--planned)" : "var(--accent)" }))}
            className="aspect-[2/1] w-full self-start rounded-xl"
          />
          <ol className="flex flex-col gap-2.5">
            {list.map((e, i) => {
              const Icon = EXTREME_ICON[e.kind];
              return (
                <li key={e.kind} className="flex items-start gap-2.5">
                  <span className="num grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: tab === "planned" ? "var(--planned)" : "var(--accent)" }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <Icon className="size-3.5" /> {e.label}
                    </span>
                    <span className="block font-medium">
                      {countryFlag(e.code)} {e.city} <span className="num text-sm text-muted">· {e.value}</span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <p className="text-sm text-muted">{tab === "planned" ? "No planned cities with a location yet." : "Your extremes will appear once a trip with mapped cities is over."}</p>
      )}
    </section>
  );
}

type SpendTab = "category" | "country" | "trip";

export function SpendingCard({ spending, currency }: { spending: SpendingStats; currency: string }) {
  const [tab, setTab] = useState<SpendTab>("category");
  const money = (n: number) => formatMoney(n, currency);
  const categories = spending.byCategory
    .map((c) => ({ category: ((EXPENSE_CATEGORIES as readonly string[]).includes(c.category) ? c.category : "other") as ExpenseCategory, value: c.amount }))
    .reduce<{ category: ExpenseCategory; value: number }[]>((acc, c) => {
      const hit = acc.find((x) => x.category === c.category);
      if (hit) hit.value += c.value;
      else acc.push({ ...c });
      return acc;
    }, []);
  const rows = tab === "country" ? spending.byCountry.map((r) => ({ ...r, label: r.key ? `${countryFlag(r.key)} ${countryName(r.key)}` : "No country" })) : spending.byTrip;
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <section className="card p-5" aria-label="Spending">
      <CardTitle
        icon={Wallet}
        right={
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: "category", label: "Category" },
              { value: "country", label: "Country" },
              { value: "trip", label: "Trip" },
            ]}
          />
        }
      >
        Spending
      </CardTitle>
      <p className="mb-3 text-sm text-muted">
        <span className="num font-display text-2xl font-semibold text-ink">{money(spending.total)}</span> spent · {money(spending.perDay)} a day
        {spending.planned > 0 && <span className="ml-1">· {money(spending.planned)} planned</span>}
      </p>
      {!spending.total ? (
        <p className="text-sm text-muted">Spending appears here once a trip with expenses is over.</p>
      ) : tab === "category" ? (
        <CategoryDonut data={categories} currency={currency} height={240} />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.key || "none"}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">{r.label}</span>
                <span className="num shrink-0 text-muted">
                  {money(r.amount)}
                  {r.days > 0 && <span className="ml-2 text-xs">{money(r.perDay)}/day</span>}
                </span>
              </div>
              <div className="h-2 rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-visited" style={{ width: `${(r.amount / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
