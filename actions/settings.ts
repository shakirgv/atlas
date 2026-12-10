"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { homeSchema, settingsSchema, type HomeInput } from "@/lib/validation";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { fail, isMissingSchema, MIGRATION_014, MIGRATION_024, must, ok, refreshAll } from "@/actions/_util";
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
      if (changed) throw new Error(MIGRATION_024);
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
      .object({ display_name: z.string().trim().min(1, "Tell us your name").max(80), base_currency: z.string().regex(/^[A-Z]{3}$/) })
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
      if (birth_date) return { ok: false, error: MIGRATION_014 };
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
    const value = z.string().regex(/^[A-Z]{2}$/, "Pick a country").parse(code.trim().toUpperCase());
    must(await supabase.from("settings").upsert({ user_id: user.id, passport_country: value }, { onConflict: "user_id" }));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
