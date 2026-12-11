"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { homeSchema, settingsSchema, type HomeInput } from "@/lib/validation";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { fail, isMissingSchema, MIGRATION_014, MIGRATION_024, MIGRATION_028, must, ok, refreshAll } from "@/actions/_util";
import { historicalRates } from "@/lib/server/fx-history";
import { mergePrefs, readPrefs, type Prefs, type PrefsPatch } from "@/lib/prefs";
import type { Json } from "@/lib/database.types";
import { getRates } from "@/lib/fx";
import { rateToBase, round2 } from "@/lib/money";
import type { ActionResult } from "@/lib/types";
import { fillMissingTimezones } from "@/lib/server/backfill";

const partial = settingsSchema.partial();

export async function updateSettings(input: z.input<typeof partial>): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const data = partial.parse(input);
    const { data: existing } = await supabase.from("settings").select("*").maybeSingle();
    // The margin is a column 024_budget.sql adds: before it runs, leave it out, and say so only if it changed.
    if (data.exchange_margin !== undefined && existing && !("exchange_margin" in existing)) {
      const changed = Number(data.exchange_margin) !== 3;
      delete data.exchange_margin;
      if (changed) throw new Error(MIGRATION_024());
    }
    const baseChanged = data.base_currency && existing && existing.base_currency !== data.base_currency;
    must(
      await supabase
        .from("settings")
        .upsert({ user_id: user.id, ...(existing ?? {}), ...data }, { onConflict: "user_id" }),
    );
    if (baseChanged && data.base_currency) await recomputeBaseAmounts(data.base_currency);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Re-express every expense in the new base currency using the latest rates. */
async function recomputeBaseAmounts(base: string) {
  const { supabase } = await requireUser();
  const rates = await getRates(base);
  if (!rates) return;
  const { data: rows } = await supabase.from("expenses").select("id, amount, currency");
  for (const r of rows ?? []) {
    const fx = rateToBase(rates, r.currency);
    if (!fx) continue;
    await supabase
      .from("expenses")
      .update({ fx_rate: fx, amount_base: round2(Number(r.amount) * fx) })
      .eq("id", r.id);
  }
}

export async function completeWelcome(input: { display_name: string; base_currency: string }): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const data = z
      .object({ display_name: z.string().trim().min(1, { error: () => tr("validation.yourNameRequired") }).max(80), base_currency: z.string().regex(/^[A-Z]{3}$/) })
      .parse(input);
    must(await supabase.from("settings").upsert({ user_id: user.id, ...data }, { onConflict: "user_id" }));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Home location + passport country. The time zone is looked up from the coordinates unless typed in. */
export async function updateHome(input: HomeInput): Promise<ActionResult<{ timezone: string | null }>> {
  try {
    const { supabase, user } = await requireUser();
    const d = homeSchema.parse(input);
    const timezone = d.home_timezone ?? tzForCoords(d.home_lat, d.home_lng);
    const { birth_date, ...rest } = d;
    const row = { user_id: user.id, ...rest, home_timezone: timezone };
    // Before 014_birth_date.sql the column is missing: save the rest, and say so only if a date was given.
    const full: typeof row & { birth_date?: string | null } = birth_date === undefined ? row : { ...row, birth_date };
    const res = await supabase.from("settings").upsert(full, { onConflict: "user_id" });
    if (birth_date !== undefined && isMissingSchema(res.error) && /birth_date/.test(res.error?.message ?? "")) {
      must(await supabase.from("settings").upsert(row, { onConflict: "user_id" }));
      refreshAll();
      if (birth_date) return { ok: false, error: MIGRATION_014() };
      return ok({ timezone });
    }
    must(res);
    refreshAll();
    return ok({ timezone });
  } catch (e) {
    return fail(e);
  }
}

/** Look up the IANA zone for coordinates (used by forms to pre-fill an editable field). */
export async function lookupTimezone(lat: number, lng: number): Promise<ActionResult<{ timezone: string | null }>> {
  try {
    await requireUser();
    const la = z.number().min(-90).max(90).parse(lat);
    const ln = z.number().min(-180).max(180).parse(lng);
    return ok({ timezone: tzForCoords(la, ln) });
  } catch (e) {
    return fail(e);
  }
}

/** Fill `cities.timezone` for cities that have coordinates but no zone yet. Idempotent. */
export async function backfillTimezones(): Promise<ActionResult<{ updated: number }>> {
  try {
    const { supabase } = await requireUser();
    const updated = await fillMissingTimezones(supabase);
    if (updated) refreshAll();
    return ok({ updated });
  } catch (e) {
    return fail(e);
  }
}

/** The passport country, from a confirmed MRZ read on the Documents page. Only the code is sent, never the scan. */
export async function setPassportCountry(code: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const value = z.string().regex(/^[A-Z]{2}$/, { error: () => tr("validation.pickCountry") }).parse(code.trim().toUpperCase());
    must(await supabase.from("settings").upsert({ user_id: user.id, passport_country: value }, { onConflict: "user_id" }));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Settings → one preference (units, planning defaults, notifications…). Merged into settings.prefs. */
export async function savePrefs(patch: PrefsPatch): Promise<ActionResult<Prefs>> {
  try {
    const { supabase, user } = await requireUser();
    const { data: row, error } = await supabase.from("settings").select("*").maybeSingle();
    if (error) throw new Error(error.message);
    if (row && !("prefs" in row)) throw new Error(MIGRATION_028());
    const next = mergePrefs(readPrefs((row as { prefs?: unknown } | null)?.prefs), patch);
    const res = await supabase.from("settings").upsert({ user_id: user.id, prefs: next as unknown as Json } as never, { onConflict: "user_id" });
    if (isMissingSchema(res.error)) throw new Error(MIGRATION_028());
    must(res);
    refreshAll();
    return ok(next);
  } catch (e) {
    return fail(e);
  }
}

/** Passport country or birth date, each saved on its own (no Save button). */
export async function saveIdentityField(input: { passport_country?: string | null; birth_date?: string | null }): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const d = z
      .object({
        passport_country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: () => tr("validation.pickCountry") }).nullable().optional(),
        birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("errors.server.settings.useAFullDate") }).nullable().optional(),
      })
      .parse(input);
    if (d.birth_date && d.birth_date > new Date().toISOString().slice(0, 10)) throw new Error(tr("errors.server.settings.theBirthDateCanT"));
    const res = await supabase.from("settings").upsert({ user_id: user.id, ...d } as never, { onConflict: "user_id" });
    if (d.birth_date !== undefined && isMissingSchema(res.error)) throw new Error(tr("errors.sqlStepBirthDateOnly", { file: "supabase/migrations/014_birth_date.sql" }));
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * Step 1 of a base currency change: switch the currency and convert budgets and caps at today's rate.
 * The expenses are recalculated afterwards in batches (recalcBaseAmounts), with progress in the page.
 */
export async function changeBaseCurrency(code: string): Promise<ActionResult<{ total: number; capsConverted: boolean }>> {
  try {
    const { supabase, user } = await requireUser();
    const next = z.string().regex(/^[A-Z]{3}$/, { error: () => tr("errors.server.settings.pickACurrency") }).parse(code);
    const existing = must(await supabase.from("settings").select("base_currency").maybeSingle());
    const prev = existing?.base_currency ?? "USD";
    must(await supabase.from("settings").upsert({ user_id: user.id, base_currency: next }, { onConflict: "user_id" }));
    let capsConverted = false;
    if (prev !== next) {
      const rates = await getRates(next);
      const factor = rateToBase(rates, prev);
      if (factor) {
        capsConverted = true;
        const conv = (v: number | null | undefined) => (v === null || v === undefined ? v : round2(Number(v) * factor));
        const trips = must(await supabase.from("trips").select("*"));
        for (const t of trips) {
          const row = t as typeof t & { transit_cap?: number | null; category_limits?: Record<string, number> };
          const limits = row.category_limits && typeof row.category_limits === "object" ? Object.fromEntries(Object.entries(row.category_limits).map(([k, v]) => [k, round2(Number(v) * factor)])) : undefined;
          const patch: Record<string, unknown> = { total_budget: conv(row.total_budget) };
          if ("transit_cap" in row) patch.transit_cap = conv(row.transit_cap);
          if (limits) patch.category_limits = limits;
          must(await supabase.from("trips").update(patch as never).eq("id", t.id));
        }
        const stops = must(await supabase.from("trip_countries").select("id, budget").not("budget", "is", null));
        for (const s of stops) must(await supabase.from("trip_countries").update({ budget: conv(s.budget) }).eq("id", s.id));
      }
    }
    const { count } = await supabase.from("expenses").select("id", { count: "exact", head: true });
    refreshAll();
    return ok({ total: count ?? 0, capsConverted });
  } catch (e) {
    return fail(e);
  }
}

const RECALC_BATCH = 100;

/**
 * Step 2: one batch of expenses re-expressed in the base currency at the rate of their own date, or
 * today's rate when the date's rate isn't known. Call with the returned offset until done.
 */
export async function recalcBaseAmounts(offset: number): Promise<ActionResult<{ done: number; total: number; finished: boolean }>> {
  try {
    const { supabase } = await requireUser();
    const from = z.number().int().min(0).parse(offset);
    const settings = must(await supabase.from("settings").select("base_currency").maybeSingle());
    const base = settings?.base_currency ?? "USD";
    const { count } = await supabase.from("expenses").select("id", { count: "exact", head: true });
    const rows = must(await supabase.from("expenses").select("id, amount, currency, date").order("id").range(from, from + RECALC_BATCH - 1));
    const today = await getRates(base);
    const byCurrency = new Map<string, string[]>();
    for (const r of rows) if (r.currency !== base) byCurrency.set(r.currency, [...(byCurrency.get(r.currency) ?? []), r.date]);
    const history = new Map<string, Map<string, number>>();
    await Promise.all([...byCurrency].map(async ([cur, dates]) => history.set(cur, await historicalRates(cur, base, dates))));
    for (const r of rows) {
      const fx = r.currency === base ? 1 : (history.get(r.currency)?.get(r.date) ?? rateToBase(today, r.currency));
      if (!fx) continue;
      await supabase.from("expenses").update({ fx_rate: fx, amount_base: round2(Number(r.amount) * fx) }).eq("id", r.id);
    }
    const done = Math.min(from + rows.length, count ?? from + rows.length);
    const finished = rows.length < RECALC_BATCH;
    if (finished) refreshAll();
    return ok({ done, total: count ?? done, finished });
  } catch (e) {
    return fail(e);
  }
}
