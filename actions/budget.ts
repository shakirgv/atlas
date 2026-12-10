"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { parseCategoryLimits, placesOf } from "@/lib/budget";
import { tidyPlan } from "@/lib/budget-tidy";
import { countryName } from "@/lib/countries";
import { getRates } from "@/lib/fx";
import { round2 } from "@/lib/money";
import { homeOf } from "@/lib/trip-route";
import { EXPENSE_CATEGORIES, type ActionResult } from "@/lib/types";
import { fail, isMissingSchema, MIGRATION_024, must, ok, refreshAll } from "@/actions/_util";

const missing = (e: { code?: string; message: string }) => new Error(isMissingSchema(e) ? MIGRATION_024 : e.message);

export type TidyResult = { scopes: number; links: number; perDay: number; flags: number };

/**
 * The budget migration for one trip: cross-border transport moves to "Getting there & back", costs with no
 * country to "Trip-wide", existing expenses are linked to the booking they duplicate, and "~55/day"
 * estimates become per-day ones when the numbers agree (otherwise they are flagged). Safe to run again.
 */
export async function tidyBudget(tripId: string): Promise<ActionResult<TidyResult>> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripId);
    const [expenses, bookings, countries, settings] = await Promise.all([
      supabase.from("expenses").select("*").eq("trip_id", id),
      supabase.from("bookings").select("*").eq("trip_id", id),
      supabase.from("trip_countries").select("id, country_code").eq("trip_id", id),
      supabase.from("settings").select("base_currency, home_city, home_lat, home_lng, home_timezone").maybeSingle(),
    ]);
    const tcs = must(countries);
    const cities = tcs.length ? must(await supabase.from("cities").select("id, name, trip_country_id, arrive_date, depart_date").in("trip_country_id", tcs.map((c) => c.id))) : [];
    const base = settings.data?.base_currency ?? "USD";
    const rows = must(expenses);
    const list = must(bookings);
    const ctx = {
      places: placesOf(cities, tcs.map((c) => ({ id: c.id, name: countryName(c.country_code.trim()) })), homeOf(settings.data as never).name),
      bookings: list.map((b) => ({ id: b.id, from_label: b.from_label, to_label: b.to_label, from_city: b.from_city ?? null })),
    };
    const plan = tidyPlan(rows, list, cities, ctx, base, await getRates(base));
    for (const s of plan.scopes) {
      const res = await supabase.from("expenses").update({ scope: s.scope }).eq("id", s.id);
      if (res.error) throw missing(res.error);
    }
    for (const l of plan.links) {
      const res = await supabase.from("expenses").update({ booking_id: l.bookingId }).eq("id", l.expenseId);
      if (res.error) throw missing(res.error);
    }
    for (const d of plan.perDay) {
      const row = rows.find((r) => r.id === d.id)!;
      // The total stays what it was: rate × days equals it, or it wouldn't be converted.
      const res = await supabase.from("expenses").update({ per_day_rate: d.rate, per_day_days: null, amount: round2(d.rate * d.days), amount_base: round2(d.rate * d.days * Number(row.fx_rate)) }).eq("id", d.id);
      if (res.error) throw missing(res.error);
    }
    for (const f of plan.flags) {
      const res = await supabase.from("expenses").update({ review_note: f.note }).eq("id", f.id);
      if (res.error) throw missing(res.error);
    }
    refreshAll();
    return ok({ scopes: plan.scopes.length, links: plan.links.length, perDay: plan.perDay.length, flags: plan.flags.length });
  } catch (e) {
    return fail(e);
  }
}

const capSchema = z.coerce.number<number | string>().min(0, "A cap can't be negative").max(1e10).nullable();
const limitsSchema = z.record(z.enum(EXPENSE_CATEGORIES), z.coerce.number<number | string>().min(0).max(1e10).nullable());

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
    const d = limitsSchema.parse(Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === "" ? null : v])));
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
