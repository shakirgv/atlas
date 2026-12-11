"use client";
import { useTranslations } from "next-intl";
import { Building2, CalendarDays, Camera, Flag, MapPin, Wallet, type LucideIcon } from "lucide-react";
import type { Stats } from "@/lib/dashboard-stats";
import { formatMoney } from "@/lib/money";
import { ScopeToggle, useViewScope } from "@/components/common/scope-toggle";
import { Ring } from "@/components/charts/charts";
import { CountUp } from "@/components/common/motion";

const KEY = "atlas-dashboard-stats";
const COUNT_SECONDS = 0.6;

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
  const t = useTranslations();
  // With "All trips" selected there is no single trip to show.
  const scope = useViewScope(KEY, Boolean(trip));
  const s = scope === "trip" ? trip! : all;
  const used = s.budgeted ? s.spent / s.budgeted : 0;
  const money = (n: number) => formatMoney(n, currency, { compact: n >= 10000 });
  return (
    <div className="flex h-full flex-col gap-3">
      <ScopeToggle storageKey={KEY} value={scope} hasTrip={Boolean(trip)} className="self-end" />
      <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3">
        <StatCard
          icon={Flag}
          label={t("common.countries")}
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
          subtitle={t("dashboard.stats.visitedPlanned")}
        />
        <StatCard icon={Building2} label={t("common.cities")} tone="var(--wishlist)" value={<Count value={s.cities} />} subtitle={scope === "trip" ? "planned" : t("dashboard.stats.acrossTrips")} />
        <StatCard icon={CalendarDays} label={t("dashboard.stats.daysOnRoad")} tone="var(--planned)" value={<Count value={s.daysOnRoad} />} subtitle={t("dashboard.stats.soFar")} />
        <StatCard
          icon={MapPin}
          label={t("dashboard.stats.placesVisited")}
          tone="var(--accent)"
          value={<Count value={s.placesVisited} />}
          subtitle={t("dashboard.stats.ofSaved", { count: s.places })}
        />
        <StatCard
          icon={Wallet}
          label={t("dashboard.stats.budgetUsed")}
          tone="var(--visited)"
          value={<Count value={Math.round(used * 100)} format={percent} />}
          subtitle={s.budgeted ? t("dashboard.stats.spentOf", { spent: money(s.spent), budget: money(s.budgeted) }) : t("dashboard.stats.noBudget")}
          extra={<Ring value={used} size={32} stroke={4} />}
        />
        <StatCard icon={Camera} label={t("common.photos")} tone="var(--wishlist)" value={<Count value={s.photos} />} subtitle={t("dashboard.stats.photosBreakdown", { inMemories: s.photosInMemories, unsorted: s.photos - s.photosInMemories })} />
      </div>
    </div>
  );
}
