/**
 * One country stop's money in the shapes its Overview card and Budget tab show: the three totals,
 * estimates by category, and the per-city table. Pure: server, browser and tests.
 */
import { fmtNumber } from "@/lib/format";
import type { EstimateGroup } from "@/lib/budget";
import { uncountedLegTotal, type LegCost } from "@/lib/leg-costs";
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory } from "@/lib/types";

/** The categories that get a column of their own; the rest are folded into "other". */
export const BUDGET_COLUMNS = ["accommodation", "food", "transport", "activities", "flights", "shopping", "other"] as const satisfies readonly ExpenseCategory[];
export type BudgetColumn = (typeof BUDGET_COLUMNS)[number];

export const columnOf = (c: string): BudgetColumn => ((BUDGET_COLUMNS as readonly string[]).includes(c) ? (c as BudgetColumn) : "other");

export type BudgetTotals = { spent: number; estimated: number; cap: number };

/** Spent, estimated (with booked legs no estimate covers) and the cap. */
export function budgetTotals(expenses: Pick<Expense, "kind" | "amount_base">[], legCosts: LegCost[], cap: number | null | undefined): BudgetTotals {
  const sum = (kind: string) => expenses.filter((e) => e.kind === kind).reduce((s, e) => s + Number(e.amount_base), 0);
  return { spent: sum("actual"), estimated: sum("planned") + uncountedLegTotal(legCosts), cap: Number(cap ?? 0) };
}

/**
 * Widths (0–100) for the Overview bar: what is spent, what is estimated beyond it, and where the cap sits.
 * The scale is the largest of the three, so nothing runs off the end.
 */
export function budgetBar({ spent, estimated, cap }: BudgetTotals) {
  const scale = Math.max(spent, estimated, cap, 1);
  const pct = (n: number) => Math.round((n / scale) * 1000) / 10;
  return { spent: pct(spent), estimated: pct(Math.max(0, estimated - spent)), cap: cap > 0 ? pct(cap) : null, over: cap > 0 && estimated > cap };
}

/** Estimates per column, booked legs included under flights or transport. Biggest first; empty ones left out. */
export function categoryBreakdown(expenses: Pick<Expense, "kind" | "category" | "amount_base">[], legCosts: LegCost[]) {
  const totals = new Map<BudgetColumn, number>();
  const add = (c: BudgetColumn, n: number) => totals.set(c, (totals.get(c) ?? 0) + n);
  for (const e of expenses) if (e.kind === "planned") add(columnOf(e.category), Number(e.amount_base));
  for (const l of legCosts) if ((l.source === "booking" || l.source === "leg") && l.amount) add(l.mode === "flight" ? "flights" : "transport", l.amount);
  return BUDGET_COLUMNS.map((category) => ({ category, total: totals.get(category) ?? 0 }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
}

/** "≈ 12,300 RUB" next to an amount in the base currency, or null without a rate. */
export function localAmount(amountBase: number, rate: number | null | undefined, code: string | null | undefined) {
  if (!rate || !code || !Number.isFinite(rate)) return null;
  const n = amountBase * rate;
  return `≈ ${n >= 100 ? fmtNumber(Math.round(n), 0) : fmtNumber(n, 2, 2)} ${code}`;
}

export const CARD_LIMIT = 4;

export type CityRow = { cityId: string | null; name: string; total: number; byColumn: Record<BudgetColumn, number>; items: Expense[] };

/** Table rows: cities in route order, with each column's subtotal. The country-level group is left out. */
export function cityRows(groups: EstimateGroup[]): CityRow[] {
  return groups
    .filter((g) => g.cityId !== null)
    .map((g) => {
      const byColumn = Object.fromEntries(BUDGET_COLUMNS.map((c) => [c, 0])) as Record<BudgetColumn, number>;
      for (const c of g.categories) byColumn[columnOf(c.category)] += c.total;
      return { cityId: g.cityId, name: g.name, total: g.total, byColumn, items: g.categories.flatMap((c) => c.items) };
    });
}

/** "By category": every estimate under its category, with the city it belongs to. */
export function itemsByCategory(groups: EstimateGroup[]) {
  return EXPENSE_CATEGORIES.flatMap((category) => {
    const items = groups.flatMap((g) => (g.categories.find((c) => c.category === category)?.items ?? []).map((e) => ({ expense: e, city: g.cityId ? g.name : null })));
    return items.length ? [{ category, total: items.reduce((s, i) => s + Number(i.expense.amount_base), 0), items }] : [];
  });
}
