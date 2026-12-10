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
      detail: `${money(s.spent)} spent · ${money(s.planned)} planned / ${money(s.cap)}`,
      href: "/budget",
      action: "Budget",
    });
  }
  for (const l of limits) {
    if (l.over <= 0) continue;
    out.push({ id: `limit-${l.category}`, level: "warning", kind: "budget", title: `${EXPENSE_CATEGORY_META[l.category].label}: ${money(l.over)} over the limit`, detail: `${money(l.committed)} committed of ${money(l.limit)}`, href: "/budget", action: "Budget" });
  }
  if (cash && cash.shortBase > 0 && daysToDeparture !== null && daysToDeparture <= CASH_ALERT_DAYS) {
    const short = cash.rows.filter((r) => r.short > 0);
    out.push({
      id: "cash-short",
      level: daysToDeparture <= 3 ? "danger" : "warning",
      kind: "budget",
      title: `Cash: ${short.map((r) => formatMoney(r.short, r.currency)).join(" + ")} short`,
      detail: cash.bring.length ? `Bring ≈ ${cash.bring.map((b) => formatMoney(b.amount, b.currency)).join(" or ")} to exchange.` : `≈ ${money(cash.shortBase)} more cash needed.`,
      href: "/budget?tab=cash",
      action: "Cash",
    });
  }
  return out;
}
