"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Plus, Sun } from "lucide-react";
import type { TodayAllowance } from "@/lib/budget";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import type { ExpenseCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";

export type TodayItem = { id: string; title: string | null; category: string; amount_base: number };

/**
 * "Today": what the budget allows for today once estimates are set aside, what yesterday carried over,
 * and today's spending so far. Shown on the Budget overview and the dashboard while a trip is on.
 */
export function TodayCard({ today, items, currency, tripId, tripCountryId, compact }: { today: TodayAllowance; items: TodayItem[]; currency: string; tripId: string | null; tripCountryId?: string | null; compact?: boolean }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const over = today.left < 0;
  const share = today.allowance > 0 ? Math.min(1, today.spentToday / today.allowance) : 1;
  return (
    <section className={cn("flex flex-col gap-3", compact ? "rounded-xl bg-surface-2 p-3" : "card p-5 lg:col-span-12")} aria-label={t("budget.timeline.today")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <Sun className="size-4" /> {t("budget.timeline.today")}
          </p>
          <p className={cn("num font-display font-semibold", compact ? "text-lg" : "text-2xl", over && "text-danger")}>
            {over ? t("budget.capsCard.over", { amount: formatMoney(-today.left, currency) }) : t("budget.today.left", { amount: formatMoney(today.left, currency) })}
          </p>
          <p className="num text-xs text-muted">
            {tr("budget.today.ofAllowance", { amount: formatMoney(today.allowance, currency), days: today.daysLeft })}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => ws.openQuickAdd({ kind: "expense", tripId: tripId ?? undefined, tripCountryId: tripCountryId ?? undefined })}>
          <Plus /> {t("common.add")}
        </Button>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ink/8" aria-hidden>
        <div className={cn("h-full rounded-full", over ? "bg-danger" : "bg-accent")} style={{ width: `${share * 100}%` }} />
      </div>
      {today.carryOver !== 0 && (
        <p className={cn("num text-xs", today.carryOver > 0 ? "text-success" : "text-danger")}>
          {today.carryOver > 0 ? t("budget.today.carryPlus", { amount: formatMoney(today.carryOver, currency) }) : t("budget.today.carryMinus", { amount: formatMoney(-today.carryOver, currency) })}
        </p>
      )}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {items.slice(0, compact ? 3 : 8).map((e) => (
            <li key={e.id} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: EXPENSE_CATEGORY_META[e.category as ExpenseCategory]?.color }} />
              <span className="flex-1 truncate">{e.title?.split("\n")[0] || EXPENSE_CATEGORY_META[e.category as ExpenseCategory]?.label}</span>
              <span className="num font-medium">{formatMoney(e.amount_base, currency)}</span>
            </li>
          ))}
          {items.length > (compact ? 3 : 8) && <li className="text-xs text-muted">{tr("common.plusMore", { count: items.length - (compact ? 3 : 8) })}</li>}
        </ul>
      ) : (
        <p className="text-xs text-muted">{t("budget.today.nothingYet")}</p>
      )}
    </section>
  );
}
