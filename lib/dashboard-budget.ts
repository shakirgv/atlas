import { tr } from "@/lib/i18n";
import type { BudgetSummary } from "@/lib/budget";
import { EXPENSE_CATEGORY_META } from "@/lib/money";
import type { Expense, ExpenseCategory } from "@/lib/types";

/** The ten expense categories folded into five for the dashboard's bar, in a fixed order. */
const GROUPS: { key: string; label: string; color: string; categories: ExpenseCategory[] }[] = [
  { key: "transport", get label() { return tr("enums.placeCategory.transport"); }, color: EXPENSE_CATEGORY_META.transport.color, categories: ["flights", "transport"] },
  { key: "accommodation", get label() { return tr("enums.expenseCategory.accommodation"); }, color: EXPENSE_CATEGORY_META.accommodation.color, categories: ["accommodation"] },
  { key: "food", get label() { return tr("enums.placeCategory.food"); }, color: EXPENSE_CATEGORY_META.food.color, categories: ["food"] },
  { key: "activities", get label() { return tr("enums.expenseCategory.activities"); }, color: EXPENSE_CATEGORY_META.activities.color, categories: ["activities"] },
  { key: "other", get label() { return tr("budget.scopes.other"); }, color: EXPENSE_CATEGORY_META.other.color, categories: ["shopping", "visa", "insurance", "fees", "other"] },
];

export type CategoryGroup = { key: string; label: string; color: string; planned: number; actual: number };

export function categoryGroups(byCategory: BudgetSummary["byCategory"]): CategoryGroup[] {
  return GROUPS.map(({ categories, ...g }) => {
    const rows = byCategory.filter((c) => categories.includes(c.category));
    return { ...g, planned: rows.reduce((s, c) => s + c.planned, 0), actual: rows.reduce((s, c) => s + c.actual, 0) };
  });
}

/**
 * What is left for each day once flights and accommodation are paid. Each of the two counts as the
 * larger of its estimate and what was spent, so one flight entered both ways isn't taken off twice.
 */
export function dailyBudget(total: number, expenses: Pick<Expense, "category" | "kind" | "amount_base">[], days: number) {
  if (total <= 0 || days <= 0) return null;
  const sum = (category: string, kind: string) => expenses.filter((e) => e.category === category && e.kind === kind).reduce((s, e) => s + Number(e.amount_base), 0);
  const fixed = ["flights", "accommodation"].reduce((s, c) => s + Math.max(sum(c, "planned"), sum(c, "actual")), 0);
  return { perDay: Math.max(0, (total - fixed) / days), fixed, days, short: fixed > total };
}
