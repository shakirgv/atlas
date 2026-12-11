"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { parseCategoryLimits } from "@/lib/budget";
import type { TidyChange } from "@/lib/budget-tidy";
import { round2 } from "@/lib/money";
import { EXPENSE_CATEGORIES, type ActionResult } from "@/lib/types";
import { fail, isMissingSchema, MIGRATION_024, must, ok, refreshAll } from "@/actions/_util";

const missing = (e: { code?: string; message: string }) => new Error(isMissingSchema(e) ? MIGRATION_024() : e.message);

export type TidyResult = { scopes: number; links: number; perDay: number; flags: number };

const changeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("scope"), id: z.uuid(), scope: z.enum(["transit", "trip"]) }),
  z.object({ type: z.literal("link"), id: z.uuid(), bookingId: z.uuid() }),
  z.object({ type: z.literal("perDay"), id: z.uuid(), rate: z.number().positive(), days: z.number().int().min(1).max(3660) }),
  z.object({ type: z.literal("flag"), id: z.uuid(), note: z.string().trim().min(1).max(300) }),
]);

/**
 * The budget tidy-up for one trip, exactly as reviewed: the changes ticked in the dialog. Cross-border
 * transport moves to "Getting there & back", costs with no country to "Trip-wide", expenses are linked to the
 * booking they duplicate, "~55/day" estimates become per-day ones (only when rate × days is the same total)
 * and the rest are flagged. Every change is checked against the trip's own rows. Safe to run again.
 */
export async function tidyBudget(tripId: string, input: TidyChange[]): Promise<ActionResult<TidyResult>> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripId);
    const changes = z.array(changeSchema).max(2000).parse(input);
    const [expenses, bookings] = await Promise.all([supabase.from("expenses").select("id, amount, fx_rate").eq("trip_id", id), supabase.from("bookings").select("id").eq("trip_id", id)]);
    const rows = new Map(must(expenses).map((r) => [r.id, r]));
    const bookingIds = new Set(must(bookings).map((b) => b.id));
    const done: TidyResult = { scopes: 0, links: 0, perDay: 0, flags: 0 };
    for (const c of changes) {
      const row = rows.get(c.id);
      if (!row) continue;
      let patch: Record<string, unknown> | null = null;
      if (c.type === "scope") patch = { scope: c.scope };
      else if (c.type === "link" && bookingIds.has(c.bookingId)) patch = { booking_id: c.bookingId };
      // The total stays what it was: only a rate × days that equals it is converted.
      else if (c.type === "perDay" && Math.abs(round2(c.rate * c.days) - Number(row.amount)) <= 0.01) patch = { per_day_rate: c.rate, per_day_days: null, amount: round2(c.rate * c.days), amount_base: round2(c.rate * c.days * Number(row.fx_rate)) };
      else if (c.type === "flag") patch = { review_note: c.note };
      if (!patch) continue;
      const res = await supabase.from("expenses").update(patch as never).eq("id", c.id);
      if (res.error) throw missing(res.error);
      done[c.type === "scope" ? "scopes" : c.type === "link" ? "links" : c.type === "perDay" ? "perDay" : "flags"]++;
    }
    refreshAll();
    return ok(done);
  } catch (e) {
    return fail(e);
  }
}

const capSchema = z.coerce.number<number | string>().min(0, { error: () => tr("errors.server.budget.aCapCanTBe") }).max(1e10).nullable();
// Partial: a patch names only the categories it changes (a full z.record would demand all ten).
const limitsSchema = z.partialRecord(z.enum(EXPENSE_CATEGORIES), z.number("Enter a number").min(0, { error: () => tr("errors.server.budget.aLimitCanTBe") }).max(1e10).nullable());
const limitValue = (v: number | string | null | undefined) => (v === null || v === undefined || String(v).trim() === "" ? null : Number(String(v).replace(",", ".")));

/** The "Getting there & back" cap; null clears it. */
export async function setTransitCap(tripId: string, cap: number | string | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const value = cap === "" ? null : capSchema.parse(cap);
    const res = await supabase.from("trips").update({ transit_cap: value ? round2(value) : null }).eq("id", z.uuid().parse(tripId));
    if (res.error) throw missing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Sets or clears category limits; categories left out keep theirs. */
export async function setCategoryLimits(tripId: string, patch: Partial<Record<string, number | string | null>>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripId);
    const d = limitsSchema.parse(Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, limitValue(v)])));
    const current = await supabase.from("trips").select("category_limits").eq("id", id).single();
    if (current.error) throw missing(current.error);
    const next: Record<string, number> = { ...parseCategoryLimits(current.data.category_limits) };
    for (const [k, v] of Object.entries(d)) {
      if (v && v > 0) next[k] = round2(v);
      else delete next[k];
    }
    const res = await supabase.from("trips").update({ category_limits: next }).eq("id", id);
    if (res.error) throw missing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The trip's own currency wallets, created empty the first time the Cash tab opens. Nothing happens before 024. */
export async function ensureTripWallets(tripId: string, currencies: string[]): Promise<ActionResult<{ created: string[] }>> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripId);
    const codes = z.array(z.string().regex(/^[A-Z]{3}$/)).max(20).parse(currencies);
    const existing = await supabase.from("cash_wallets").select("currency").eq("trip_id", id);
    if (existing.error) {
      if (isMissingSchema(existing.error)) return ok({ created: [] });
      throw new Error(existing.error.message);
    }
    const have = new Set(existing.data.map((w) => w.currency));
    const created = codes.filter((c) => !have.has(c));
    if (created.length) must(await supabase.from("cash_wallets").insert(created.map((currency) => ({ user_id: user.id, trip_id: id, currency }))));
    if (created.length) refreshAll();
    return ok({ created });
  } catch (e) {
    return fail(e);
  }
}

/** Hides a wallet from the trip, with its history kept; unarchiving brings it back. */
export async function archiveWallet(id: string, archived = true): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("cash_wallets").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", z.uuid().parse(id));
    if (res.error) throw missing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
