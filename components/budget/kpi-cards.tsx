"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { AlertTriangle, CalendarClock, CalendarDays, Coins, Flag, Info, PiggyBank, Scale, Target, TrendingUp, Wallet } from "lucide-react";
import type { BudgetSummary, LimitRow } from "@/lib/budget";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CountUp, Stagger, StaggerItem } from "@/components/common/motion";
import { Hint } from "@/components/ui/hint";

/** Full size until the longest figure would outgrow its card, then only as small as that length needs. */
const fitFigure = (length: number) => `min(24px, calc(100cqi / ${(length * 0.6).toFixed(1)}))`;

type Card = { key: string; label: string; value: number | null; text?: string; icon: typeof Target; tone: string; hint: React.ReactNode; danger?: boolean; info?: React.ReactNode };

function KpiCard({ c, money, longest }: { c: Card; money: (n: number) => string; longest: number }) {
  const t = useTranslations();
  return (
    <div className="card flex h-full flex-col gap-2 p-4">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <c.icon className="size-4 shrink-0" style={{ color: c.tone }} /> <span className="min-w-0 flex-1 truncate">{c.label}</span>
        {c.info && (
          <Hint label={t("budget.kpi.howWorkedOut", { label: c.label.toLowerCase() })} content={c.info} className="grid size-6 shrink-0 place-items-center text-muted hover:text-ink">
            <Info className="size-3.5" />
          </Hint>
        )}
      </div>
      <div className="@container">
        <div style={{ fontSize: fitFigure(longest) }}>
          {c.value === null ? (
            <span className="num block whitespace-nowrap font-display font-semibold leading-none">{c.text ?? "—"}</span>
          ) : (
            <CountUp value={c.value} format={(n) => money(n)} className={cn("num block whitespace-nowrap font-display font-semibold leading-none", c.danger && "text-danger")} />
          )}
        </div>
      </div>
      <span className={cn("text-xs", c.danger ? "font-medium text-danger" : "text-muted")}>{c.hint}</span>
    </div>
  );
}

/** Warnings worth seeing next to the numbers: caps and category limits that are exceeded. */
export function WarningChips({ summary: s, limits, currency }: { summary: BudgetSummary; limits: LimitRow[]; currency: string }) {
  const t = useTranslations();
  const money = (n: number) => formatMoney(n, currency);
  const chips = [
    ...s.caps.rows.filter((r) => r.over > 0).map((r) => ({ key: r.key, text: `${r.flag ? `${r.flag} ` : ""}${r.name}: ${money(r.over)} over the cap` })),
    ...limits.filter((l) => l.over > 0).map((l) => ({ key: l.category, text: `${l.category[0]!.toUpperCase()}${l.category.slice(1)}: ${money(l.over)} over the limit` })),
    ...(s.totalBudget > 0 && s.unallocated < 0 ? [{ key: "unallocated", text: t("budget.kpi.overPlanned", { amount: money(-s.unallocated) }) }] : []),
  ];
  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={t("budget.kpi.warnings")}>
      {chips.map((c) => (
        <li key={c.key} className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-medium">
          <AlertTriangle className="size-3.5 text-danger" /> {c.text}
        </li>
      ))}
    </ul>
  );
}

/** Row 1: the trip budget and where it stands. Row 2: the days. All figures follow the budget definitions. */
export function KpiCards({ summary: s, currency }: { summary: BudgetSummary; currency: string }) {
  const t = useTranslations();
  const money = (n: number) => formatMoney(n, currency);
  const hasBudget = s.totalBudget > 0;
  const { phase, daysUntilStart, daysLeft, daysElapsed } = s.span;
  const v = s.variance;
  const row1: Card[] = [
    { key: "budget", label: t("budget.kpi.tripBudget"), value: s.totalBudget, icon: Target, tone: "var(--ink)", hint: hasBudget ? t("budget.kpi.tripBudgetHint") : t("budget.kpi.notSet") },
    {
      key: "committed",
      label: t("budget.kpi.committed"),
      value: s.committed,
      icon: Scale,
      tone: "var(--planned)",
      hint: t("budget.kpi.committedSplit", { spent: money(s.spent), planned: money(s.planned) }),
      info: (
        <div className="flex flex-col gap-1">
          <p>{t("budget.kpi.committedFormula")}</p>
          {v.count > 0 && (
            <p>
              {v.total > 0 ? tr("budget.kpiCards.varianceAbove", { amount: money(v.total), count: v.count }) : v.total < 0 ? tr("budget.kpiCards.varianceBelow", { amount: money(-v.total), count: v.count }) : tr("budget.kpiCards.varianceExact", { count: v.count })}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "unallocated",
      label: t("budget.kpi.unallocated"),
      value: hasBudget ? s.unallocated : null,
      icon: PiggyBank,
      tone: s.unallocated < 0 ? "var(--danger)" : "var(--accent)",
      danger: hasBudget && s.unallocated < 0,
      hint: !hasBudget ? t("budget.kpi.setBudget") : s.unallocated < 0 ? t("budget.kpi.overPlanned", { amount: money(-s.unallocated) }) : s.unallocated === 0 ? t("budget.kpi.everyUnitPlanned") : t("budget.kpi.notPlannedYet"),
      info: t("budget.kpi.unallocatedFormula"),
    },
    { key: "left", label: t("budget.leftToSpend"), value: hasBudget ? s.leftToSpend : null, icon: Wallet, tone: "var(--visited)", danger: hasBudget && s.leftToSpend < 0, hint: !hasBudget ? t("budget.kpi.setBudget") : s.leftToSpend < 0 ? t("budget.overBudget") : t("budget.kpi.leftToSpendHint"), info: t("budget.kpi.leftToSpendFormula") },
  ];
  const row2: Card[] = [
    {
      key: "perDay",
      label: t("budget.kpi.perDayRemaining"),
      value: s.perDayRemaining,
      text: hasBudget ? "—" : t("budget.setBudget"),
      icon: Coins,
      tone: "var(--visited)",
      danger: (s.perDayRemaining ?? 0) < 0,
      hint: s.perDayRemaining === null ? (phase === "after" ? t("budget.kpi.tripOver") : phase === "undated" ? t("budget.kpi.addTripDates") : t("budget.kpi.setBudget")) : t("budget.table.over", { currency: tr("units.days", { count: daysLeft }) }),
      info:
        phase === "during"
          ? t("budget.kpiCards.tripBudgetSpentRemainingPlanned")
          : t("budget.kpiCards.tripBudgetCommittedTripDays"),
    },
    phase === "during" || phase === "after"
      ? { key: "avg", label: t("budget.kpi.avgSpentPerDay"), value: s.avgSpentPerDay, icon: TrendingUp, tone: "var(--wishlist)", hint: t("budget.table.over", { currency: tr("units.days", { count: daysElapsed }) }) }
      : { key: "avg", label: t("budget.kpi.avgSpentPerDay"), value: null, text: phase === "before" ? tr("units.days", { count: daysUntilStart }) : "—", icon: CalendarClock, tone: "var(--wishlist)", hint: phase === "before" ? t("budget.kpiCards.tripStarts", { days: tr("units.days", { count: daysUntilStart }) }) : t("budget.kpi.addTripDates") },
    {
      key: "days",
      label: t("budget.kpi.daysLeft"),
      value: null,
      text: phase === "undated" ? "—" : String(daysLeft),
      icon: phase === "during" ? CalendarDays : Flag,
      tone: "var(--accent)",
      hint: phase === "before" ? t("budget.kpiCards.allAhead", { tripDays: tr("units.tripDays", { count: s.span.tripDays }) }) : phase === "during" ? t("budget.kpi.dayOf", { day: daysElapsed, total: s.span.tripDays }) : phase === "after" ? t("budget.kpi.tripOver") : t("budget.kpi.addTripDates"),
    },
  ];
  const longest = Math.max(...[...row1, ...row2].map((c) => (c.value === null ? (c.text ?? "—").length : money(c.value).length)));
  return (
    <div className="flex flex-col gap-3">
      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {row1.map((c) => (
          <StaggerItem key={c.key}>
            <KpiCard c={c} money={money} longest={longest} />
          </StaggerItem>
        ))}
      </Stagger>
      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {row2.map((c, i) => (
          <StaggerItem key={c.key} className={cn(i === row2.length - 1 && "max-lg:col-span-2")}>
            <KpiCard c={c} money={money} longest={longest} />
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  );
}
