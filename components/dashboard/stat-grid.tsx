"use client";
import { Building2, CalendarDays, Camera, Flag, MapPin, Wallet, type LucideIcon } from "lucide-react";
import type { Stats } from "@/lib/dashboard-stats";
import { formatMoney } from "@/lib/money";
import { setStoredValue, useStoredValue } from "@/lib/language/use-device";
import { cn } from "@/lib/utils";
import { Ring } from "@/components/charts/charts";
import { CountUp } from "@/components/common/motion";

const KEY = "atlas-dashboard-stats";
const COUNT_SECONDS = 0.6;

const SCOPES = [
  { value: "trip", label: "This trip" },
  { value: "all", label: "All time" },
] as const;

function Count({ value, format }: { value: number; format?: (n: number) => string }) {
  return <CountUp value={value} format={format} duration={COUNT_SECONDS} />;
}

const percent = (n: number) => `${Math.round(n)}%`;

function StatCard({ icon: Icon, label, tone, value, subtitle, extra }: { icon: LucideIcon; label: string; tone: string; value: React.ReactNode; subtitle: string; extra?: React.ReactNode }) {
  return (
    <div className="card flex h-full min-w-0 flex-col justify-between gap-2 p-3 sm:p-4">
      <p className="flex items-center gap-2 text-[13px] leading-tight text-muted">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${tone} 15%, transparent)` }}>
          <Icon className="size-4" style={{ color: tone }} />
        </span>
        {label}
      </p>
      <div className="flex h-8 items-center justify-between gap-2">
        <p className="num font-display text-[28px] font-semibold leading-none">{value}</p>
        {extra}
      </div>
      <p className="text-[11px] leading-4 text-muted sm:text-xs">{subtitle}</p>
    </div>
  );
}

/** The six numbers, for the active trip or for every trip together. */
export function StatGrid({ trip, all, currency }: { trip: Stats | null; all: Stats; currency: string }) {
  const stored = useStoredValue(KEY);
  // With "All trips" selected there is no single trip to show.
  const scope = trip && stored !== "all" ? "trip" : "all";
  const s = scope === "trip" ? trip! : all;
  const used = s.budgeted ? s.spent / s.budgeted : 0;
  const money = (n: number) => formatMoney(n, currency, { compact: n >= 10000 });
  return (
    <div className="flex h-full flex-col gap-3">
      <div role="radiogroup" aria-label="Numbers shown" className="flex w-fit self-end rounded-full border border-border bg-surface p-0.5 text-xs font-medium">
        {SCOPES.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={scope === o.value}
            disabled={o.value === "trip" && !trip}
            onClick={() => setStoredValue(KEY, o.value)}
            className={cn("h-7 rounded-full px-3 transition-colors disabled:opacity-40", scope === o.value ? "bg-accent-soft text-accent" : "text-muted hover:text-ink")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3">
        <StatCard
          icon={Flag}
          label="Countries"
          tone="var(--visited)"
          value={
            <>
              <Count value={s.visited} />
              <span className="text-lg text-muted">
                {" "}
                / <Count value={s.planned} />
              </span>
            </>
          }
          subtitle="visited / planned"
        />
        <StatCard icon={Building2} label="Cities" tone="var(--wishlist)" value={<Count value={s.cities} />} subtitle={scope === "trip" ? "planned" : "across all trips"} />
        <StatCard icon={CalendarDays} label="Days on the road" tone="var(--planned)" value={<Count value={s.daysOnRoad} />} subtitle="so far" />
        <StatCard
          icon={MapPin}
          label="Places visited"
          tone="var(--accent)"
          value={<Count value={s.placesVisited} />}
          subtitle={`of ${s.places} saved`}
        />
        <StatCard
          icon={Wallet}
          label="Budget used"
          tone="var(--visited)"
          value={<Count value={Math.round(used * 100)} format={percent} />}
          subtitle={s.budgeted ? `${money(s.spent)} of ${money(s.budgeted)}` : "no budget set"}
          extra={<Ring value={used} size={32} stroke={4} />}
        />
        <StatCard icon={Camera} label="Photos" tone="var(--wishlist)" value={<Count value={s.photos} />} subtitle={`${s.photosInMemories} in memories · ${s.photos - s.photosInMemories} unsorted`} />
      </div>
    </div>
  );
}
