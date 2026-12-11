import { tr } from "@/lib/i18n";
/** The spend guard, as a pure function so it can be tested. */
export type BudgetState = "unset" | "ok" | "warn" | "blocked";

export type BudgetCheck = {
  state: BudgetState;
  monthSpent: number;
  daySpent: number;
  monthlyLimit: number | null;
  dailyLimit: number | null;
  /** Share of the monthly limit used, 0..1+ (null without a limit). */
  ratio: number | null;
  reason: string | null;
};

export const WARN_AT = 0.8;

export function evaluateBudget(a: { monthSpent: number; daySpent: number; monthlyLimit: number | null; dailyLimit: number | null }): BudgetCheck {
  const base = { ...a, ratio: a.monthlyLimit ? a.monthSpent / a.monthlyLimit : null };
  if (!a.monthlyLimit) return { ...base, state: "unset", reason: tr("errors.server.budget.setYourMonthlyAiLimit") };
  if (a.monthSpent >= a.monthlyLimit) return { ...base, state: "blocked", reason: tr("errors.server.budget.monthlyAiLimitReached") };
  if (a.dailyLimit && a.daySpent >= a.dailyLimit) return { ...base, state: "blocked", reason: tr("errors.server.budget.dailyAiLimitReached") };
  const dailyRatio = a.dailyLimit ? a.daySpent / a.dailyLimit : 0;
  if (base.ratio! >= WARN_AT || dailyRatio >= WARN_AT) return { ...base, state: "warn", reason: null };
  return { ...base, state: "ok", reason: null };
}

/** UTC month start / day start, as ISO strings. Limits reset on the 1st (UTC). */
export function periodStarts(now = new Date()) {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  return { month, day };
}

/** Straight-line projection of month-to-date spend to the month end. */
export function projectMonth(monthSpent: number, now = new Date()) {
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = Math.max(1, now.getUTCDate() - 1 + now.getUTCHours() / 24);
  return (monthSpent / elapsed) * daysInMonth;
}
