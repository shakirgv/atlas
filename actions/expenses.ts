"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { expenseSchema, markPaidSchema, type ExpenseInput, type MarkPaidInput } from "@/lib/validation";
import { planPayment } from "@/lib/budget";
import { round2 } from "@/lib/money";
import { getRates } from "@/lib/fx";
import { stayDays } from "@/lib/stay";
import { syncExpenseSpend, walletForCurrency } from "@/lib/server/cash";
import { cleanupEntityPhotos } from "@/lib/storage";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fail, isMissingSchema, MIGRATION_024, must, ok, refreshAll } from "@/actions/_util";
import type { FxRatesResult } from "@/lib/action-types";
import type { ActionResult } from "@/lib/types";

/** A cash payment needs a wallet in the expense's currency: the chosen one, or the trip's, created for it. */
async function resolveWallet(supabase: ServerSupabase, userId: string, d: { payment_method: string; wallet_id: string | null; currency: string; trip_id: string }) {
  if (d.payment_method !== "cash") return null;
  if (!d.wallet_id) return walletForCurrency(supabase, userId, d.currency, d.trip_id);
  const wallet = must(await supabase.from("cash_wallets").select("currency").eq("id", d.wallet_id).single());
  if (wallet.currency !== d.currency) throw new Error(tr("errors.server.expenses.pickAWalletForA", { currency: d.currency }));
  return d.wallet_id;
}

/** Fields only 024_budget.sql adds. Before it runs they are left out of the write, and the result says so. */
const NEW_FIELDS = ["scope", "per_day_rate", "per_day_days", "card_label", "estimate_id", "estimate_amount_base", "booking_id", "cancelled_at", "review_note"] as const;

type Row = Record<string, unknown>;

/** Writes with every field; on a missing column, again with the old ones. `full` says which happened. */
async function writeExpense(supabase: ServerSupabase, row: Row, id?: string): Promise<{ id: string; full: boolean }> {
  const run = (values: Row) => (id ? supabase.from("expenses").update(values as never).eq("id", id).select("id").single() : supabase.from("expenses").insert(values as never).select("id").single());
  const res = await run(row);
  if (!res.error) return { id: res.data.id, full: true };
  if (!isMissingSchema(res.error)) throw new Error(res.error.message);
  const core = Object.fromEntries(Object.entries(row).filter(([k]) => !(NEW_FIELDS as readonly string[]).includes(k)));
  const again = await run(core);
  if (again.error) throw new Error(again.error.message);
  const lost = NEW_FIELDS.some((k) => row[k] !== undefined && row[k] !== null);
  return { id: again.data.id, full: !lost };
}

/** A per-day estimate's days: as typed, else the stay of its city. */
async function perDayDays(supabase: ServerSupabase, d: { per_day_rate: number | null; per_day_days: number | null; city_id: string | null }) {
  if (d.per_day_rate === null) return null;
  if (d.per_day_days) return d.per_day_days;
  if (!d.city_id) throw new Error(tr("errors.server.expenses.pickACityOrEnter"));
  const city = must(await supabase.from("cities").select("arrive_date, depart_date").eq("id", d.city_id).single());
  const days = stayDays(city.arrive_date, city.depart_date);
  if (!days) throw new Error(tr("errors.server.expenses.theCityHasNoDates"));
  return days;
}

/** The row to save: amounts rounded and converted; a per-day estimate's amount is rate × days. */
async function rowOf(supabase: ServerSupabase, userId: string, input: ExpenseInput) {
  const d = expenseSchema.parse(input);
  const wallet_id = await resolveWallet(supabase, userId, d);
  const days = await perDayDays(supabase, d);
  const amount = days && d.per_day_rate ? round2(d.per_day_rate * days) : round2(d.amount);
  const row = { ...d, wallet_id, amount, amount_base: round2(amount * d.fx_rate), card_label: d.payment_method === "card" ? d.card_label : null };
  return { d, row, amount };
}

/** The booking an expense is linked to takes its amount and currency, so the two never disagree. */
async function syncBookingCost(supabase: ServerSupabase, expenseId: string, amount: number, currency: string) {
  const link = await supabase.from("expenses").select("booking_id, kind").eq("id", expenseId).maybeSingle();
  const bookingId = (link.data as { booking_id?: string | null } | null)?.booking_id;
  if (link.error || !bookingId || link.data?.kind !== "planned") return;
  must(await supabase.from("bookings").update({ cost: amount, currency }).eq("id", bookingId));
}

export type SaveExpenseResult = { id: string; needsMigration?: string };

export async function createExpense(input: ExpenseInput): Promise<ActionResult<SaveExpenseResult>> {
  try {
    const { supabase, user } = await requireUser();
    const { d, row, amount } = await rowOf(supabase, user.id, input);
    const saved = await writeExpense(supabase, row);
    await syncExpenseSpend(supabase, { id: saved.id, payment_method: d.payment_method, wallet_id: row.wallet_id, kind: d.kind, amount, date: d.date, title: d.title });
    refreshAll();
    return ok({ id: saved.id, needsMigration: saved.full ? undefined : MIGRATION_024() });
  } catch (e) {
    return fail(e);
  }
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<ActionResult<SaveExpenseResult>> {
  try {
    const { supabase, user } = await requireUser();
    const expenseId = z.uuid().parse(id);
    const { d, row, amount } = await rowOf(supabase, user.id, input);
    const saved = await writeExpense(supabase, row, expenseId);
    await syncExpenseSpend(supabase, { id: expenseId, payment_method: d.payment_method, wallet_id: row.wallet_id, kind: d.kind, amount, date: d.date, title: d.title });
    await syncBookingCost(supabase, expenseId, amount, d.currency);
    refreshAll();
    return ok({ id: expenseId, needsMigration: saved.full ? undefined : MIGRATION_024() });
  } catch (e) {
    return fail(e);
  }
}

export type MarkPaidResult = { paidId: string; full: boolean; estimateBase: number; paidBase: number; variance: number | null; remainingBase: number; needsMigration?: string };

/**
 * Pays an estimate. Paid in full, the planned row becomes the spent row and keeps what was estimated, for the
 * variance. A deposit becomes a spent row linked to the estimate, and the rest stays planned.
 */
export async function markExpensePaid(id: string, input: MarkPaidInput): Promise<ActionResult<MarkPaidResult>> {
  try {
    const { supabase, user } = await requireUser();
    const estimateId = z.uuid().parse(id);
    const d = markPaidSchema.parse(input);
    const est = must(await supabase.from("expenses").select("*").eq("id", estimateId).single());
    if (est.kind !== "planned") throw new Error(tr("errors.server.expenses.thisExpenseIsAlreadyPaid"));
    const wallet_id = await resolveWallet(supabase, user.id, { payment_method: d.payment_method, wallet_id: d.wallet_id, currency: d.currency, trip_id: est.trip_id });
    const amount = round2(d.amount);
    const paidBase = round2(amount * d.fx_rate);
    const estimateBase = Number(est.amount_base);
    const plan = planPayment(estimateBase, paidBase, d.partial);
    const paid = { kind: "actual", amount, currency: d.currency, fx_rate: d.fx_rate, amount_base: paidBase, date: d.date, payment_method: d.payment_method, wallet_id, card_label: d.payment_method === "card" ? d.card_label : null };
    let paidId = estimateId;
    let full = true;
    if (plan.full) {
      const saved = await writeExpense(supabase, { ...paid, estimate_amount_base: (est as { estimate_amount_base?: number | null }).estimate_amount_base ?? estimateBase }, estimateId);
      full = saved.full;
    } else {
      const { id: _id, created_at: _c, user_id: _u, ...copy } = est;
      void _id;
      void _c;
      void _u;
      const saved = await writeExpense(supabase, { ...copy, ...paid, estimate_id: estimateId, estimate_amount_base: null, per_day_rate: null, per_day_days: null, booking_id: null, review_note: null });
      paidId = saved.id;
      full = saved.full;
      const remaining = plan.remainingBase;
      const rate = Number(est.fx_rate) || 1;
      must(await supabase.from("expenses").update({ amount: round2(remaining / rate), amount_base: remaining }).eq("id", estimateId));
      // A per-day estimate is no longer rate × days once part of it is paid.
      await supabase.from("expenses").update({ per_day_rate: null, per_day_days: null } as never).eq("id", estimateId);
    }
    await syncExpenseSpend(supabase, { id: paidId, payment_method: d.payment_method, wallet_id, kind: "actual", amount, date: d.date, title: est.title });
    refreshAll();
    return ok({ paidId, full: plan.full, estimateBase, paidBase, variance: plan.variance, remainingBase: plan.remainingBase, needsMigration: full ? undefined : MIGRATION_024() });
  } catch (e) {
    return fail(e);
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const expenseId = z.uuid().parse(id);
    // The spend goes with its expense, so the wallet gets the money back. A deleted fee no longer shows on its withdrawal.
    must(await supabase.from("cash_transactions").delete().eq("expense_id", expenseId).eq("type", "spend"));
    must(await supabase.from("cash_transactions").update({ fee_amount: null, fee_currency: null }).eq("fee_expense_id", expenseId));
    must(await supabase.from("expenses").delete().eq("id", expenseId));
    await cleanupEntityPhotos(supabase, [expenseId]);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Latest rates for the client's live "≈ $12.40" preview. */
export async function fetchRates(base: string): Promise<FxRatesResult> {
  try {
    await requireUser();
    const rates = await getRates(z.string().regex(/^[A-Z]{3}$/).parse(base));
    return rates ? { ok: true, data: rates } : { ok: false, error: tr("errors.noManualRate") };
  } catch (e) {
    return fail(e);
  }
}
