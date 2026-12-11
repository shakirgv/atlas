import { tr } from "@/lib/i18n";
/**
 * Heads-up items about a trip's money: caps passed once planned costs count, category limits passed, and,
 * from two weeks before departure, cash the wallets don't cover. Pure: server, browser and tests.
 */
import type { Alert } from "@/lib/alerts";
import type { CashPlan, LimitRow, ScopeTotals } from "@/lib/budget";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";

/** Within this many days of departure a cash shortfall is worth a heads-up. */
export const CASH_ALERT_DAYS = 14;

export function budgetAlerts({ scopes, limits, cash, daysToDeparture, tripOver, currency }: { scopes: ScopeTotals[]; limits: LimitRow[]; cash: CashPlan | null; daysToDeparture: number | null; tripOver: boolean; currency: string }): Alert[] {
  if (tripOver) return [];
  const money = (n: number) => formatMoney(n, currency);
  const out: Alert[] = [];
  // Countries come from buildAlerts, for every trip; here only "Getting there & back".
  for (const s of scopes) {
    if (s.over <= 0 || s.kind === "country") continue;
    out.push({
      id: `cap-${s.key}`,
      level: "warning",
      kind: "budget",
      title: `${s.flag ? `${s.flag} ` : ""}${s.name}: ${money(s.over)} over the cap`,
      detail: tr("budget.capsCard.capLine", { spent: money(s.spent), planned: money(s.planned), cap: money(s.cap) }),
      href: "/budget",
      action: tr("budget.timeline.budgetLine"),
    });
  }
  for (const l of limits) {
    if (l.over <= 0) continue;
    out.push({ id: `limit-${l.category}`, level: "warning", kind: "budget", title: tr("budget.kpi.limitOverChip", { category: EXPENSE_CATEGORY_META[l.category].label, amount: money(l.over) }), detail: tr("lib.budgetAlerts.committed", { amount: money(l.committed), amount2: money(l.limit) }), href: "/budget", action: tr("budget.timeline.budgetLine") });
  }
  if (cash && cash.shortBase > 0 && daysToDeparture !== null && daysToDeparture <= CASH_ALERT_DAYS) {
    const short = cash.rows.filter((r) => r.short > 0);
    out.push({
      id: "cash-short",
      level: daysToDeparture <= 3 ? "danger" : "warning",
      kind: "budget",
      title: tr("budget.alerts.cashShort", { amounts: short.map((r) => formatMoney(r.short, r.currency)).join(" + ") }),
      detail: cash.bring.length ? tr("budget.alerts.cashBring", { amounts: cash.bring.map((b) => formatMoney(b.amount, b.currency)).join(" or ") }) : tr("budget.alerts.cashMore", { amount: money(cash.shortBase) }),
      href: "/budget?tab=cash",
      action: tr("budget.cash"),
    });
  }
  return out;
}
