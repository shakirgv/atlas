"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { getRates } from "@/lib/fx";
import { rateToBase, round2 } from "@/lib/money";
import { needsApplication, REQUIREMENT_META } from "@/lib/entry";
import { countryName } from "@/lib/countries";
import { visaSuggestion } from "@/lib/visa-suggestions";
import { entryBulkSchema, entryPatchSchema, type EntryBulkPatch, type EntryPatch } from "@/lib/validation";
import { fail, isMissingSchema, MIGRATION_006, MIGRATION_027, must, mustMaybe, ok, refreshAll } from "@/actions/_util";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const NEW_FIELDS = ["processing_days", "application_ref", "draft_source", "expense_id"] as const;

async function upsertEntry(supabase: ServerSupabase, userId: string, id: string, countryCode: string, passportCountry: string | null, data: Record<string, unknown>) {
  const { error } = await supabase.from("entry_requirements").upsert(
    { user_id: userId, trip_country_id: id, country_code: countryCode.trim(), passport_country: passportCountry, ...data } as never,
    { onConflict: "trip_country_id" },
  );
  if (isMissingSchema(error) && ("validity_rule_months" in data || "validity_rule_from" in data)) throw new Error(MIGRATION_006);
  if (isMissingSchema(error) && NEW_FIELDS.some((k) => k in data)) throw new Error(MIGRATION_027);
  must({ data: null, error });
}

/** Saves the sent fields of a country's entry requirement, creating the row on first use. */
export async function saveEntryRequirement(tripCountryId: string, patch: EntryPatch): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripCountryId);
    const data = entryPatchSchema.parse(patch);
    // RLS only returns my own rows, so this also proves the trip country is mine.
    const tc = must(await supabase.from("trip_countries").select("country_code").eq("id", id).single());
    const settings = mustMaybe(await supabase.from("settings").select("passport_country").maybeSingle());
    if (data.validity_rule_months && !settings?.passport_country) throw new Error("Set your passport country first: a validity rule belongs to one passport.");
    // The rule is bound to the passport it is being recorded for. Saving anything else leaves that alone.
    const rule = "validity_rule_months" in data ? { validity_rule_passport: data.validity_rule_months ? (settings?.passport_country ?? null) : null } : {};
    await upsertEntry(supabase, user.id, id, tc.country_code, settings?.passport_country ?? null, { ...data, ...rule });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** A draft from a suggestion may only be verified once an official source is saved. Checked here, not in the browser. */
async function verifyRow(supabase: ServerSupabase, id: string, date: string, officialUrl?: string | null) {
  const row = await supabase.from("entry_requirements").select("*").eq("trip_country_id", id).maybeSingle();
  must({ data: null, error: row.error });
  const current = row.data as ({ official_url: string | null; draft_source?: string | null } | null);
  const url = officialUrl !== undefined ? officialUrl : current?.official_url;
  if (current?.draft_source && !url) return { ok: false as const };
  const patch: Record<string, unknown> = { last_verified_on: date };
  if (current?.draft_source) patch.draft_source = null;
  return { ok: true as const, patch };
}

/** "Mark as verified today". The date comes from the server, not the browser. */
export async function markEntryVerified(tripCountryId: string): Promise<ActionResult<{ date: string }>> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripCountryId);
    const date = todayIso();
    const tc = must(await supabase.from("trip_countries").select("country_code").eq("id", id).single());
    const settings = mustMaybe(await supabase.from("settings").select("passport_country").maybeSingle());
    const v = await verifyRow(supabase, id, date);
    if (!v.ok) throw new Error("This is a draft from an unverified suggestion. Add the official source you checked, then mark it as verified.");
    await upsertEntry(supabase, user.id, id, tc.country_code, settings?.passport_country ?? null, v.patch);
    refreshAll();
    return ok({ date });
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Use as draft": copies the bundled suggestion into the form. Worked out here from the passport in Settings and
 * the country, so nothing the browser sends can pass for one. It is marked as a draft and left unverified.
 */
export async function applySuggestionDraft(tripCountryId: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripCountryId);
    const tc = must(await supabase.from("trip_countries").select("country_code").eq("id", id).single());
    const settings = mustMaybe(await supabase.from("settings").select("*").maybeSingle()) as { passport_country: string | null; visa_suggestions?: boolean } | null;
    const s = visaSuggestion(settings?.passport_country, tc.country_code, settings?.visa_suggestions !== false);
    if (!s) throw new Error("There is no suggestion for this country.");
    const current = mustMaybe(await supabase.from("entry_requirements").select("status").eq("trip_country_id", id).maybeSingle());
    const status = current?.status && current.status !== "not_checked" ? current.status : needsApplication(s.type) ? "to_apply" : s.type === "visa_on_arrival" ? "to_apply" : "not_needed";
    await upsertEntry(supabase, user.id, id, tc.country_code, settings?.passport_country ?? null, {
      requirement_type: s.type,
      allowed_stay_days: s.days,
      status,
      draft_source: "suggestion",
      last_verified_on: null,
    });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** What a country's row held before a bulk change, so Undo can put it back exactly. */
export type EntrySnapshot = { tripCountryId: string; existed: boolean; values: Record<string, unknown> };

const BULK_FIELDS = ["requirement_type", "status", "allowed_stay_days", "official_url", "last_verified_on", "draft_source"] as const;

/** One change for many countries. Rows that don't exist yet are created. Drafts without a source are skipped for "verified". */
export async function bulkSaveEntries(tripCountryIds: string[], patch: EntryBulkPatch): Promise<ActionResult<{ before: EntrySnapshot[]; skipped: string[] }>> {
  try {
    const { supabase, user } = await requireUser();
    const ids = z.array(z.uuid()).min(1).max(500).parse(tripCountryIds);
    const p = entryBulkSchema.parse(patch);
    const tcs = must(await supabase.from("trip_countries").select("id, country_code").in("id", ids));
    if (tcs.length !== ids.length) throw new Error("Some of these countries no longer exist. Reload and try again.");
    const settings = mustMaybe(await supabase.from("settings").select("passport_country").maybeSingle());
    const existing = await supabase.from("entry_requirements").select("*").in("trip_country_id", ids);
    must({ data: null, error: existing.error });
    const rows = new Map((existing.data ?? []).map((r) => [r.trip_country_id, r as unknown as Record<string, unknown>]));
    const date = todayIso();
    const before: EntrySnapshot[] = [];
    const skipped: string[] = [];
    const { verify, ...fields } = p;
    for (const tc of tcs) {
      const row = rows.get(tc.id);
      const data: Record<string, unknown> = { ...fields };
      if (verify) {
        const v = await verifyRow(supabase, tc.id, date, fields.official_url);
        if (!v.ok) {
          skipped.push(countryName(tc.country_code));
          if (!Object.keys(fields).length) continue;
        } else Object.assign(data, v.patch);
      }
      before.push({ tripCountryId: tc.id, existed: Boolean(row), values: Object.fromEntries(BULK_FIELDS.filter((k) => row && k in row).map((k) => [k, row![k]])) });
      await upsertEntry(supabase, user.id, tc.id, tc.country_code, settings?.passport_country ?? null, data);
    }
    refreshAll();
    return ok({ before, skipped });
  } catch (e) {
    return fail(e);
  }
}

/** Undo for a bulk change: rows it created are removed, the others get their old values back. */
export async function restoreEntries(before: EntrySnapshot[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const list = z
      .array(z.object({ tripCountryId: z.uuid(), existed: z.boolean(), values: z.record(z.string(), z.unknown()) }))
      .max(500)
      .parse(before);
    const created = list.filter((b) => !b.existed).map((b) => b.tripCountryId);
    if (created.length) must(await supabase.from("entry_requirements").delete().in("trip_country_id", created));
    for (const b of list.filter((x) => x.existed)) {
      // Only the fields a bulk change can touch, re-checked by the same schema as a single save.
      const values = Object.fromEntries(Object.entries(b.values).filter(([k]) => (BULK_FIELDS as readonly string[]).includes(k)));
      const { draft_source, ...rest } = values;
      const data = { ...entryPatchSchema.parse(rest), ...(draft_source === "suggestion" || draft_source === null ? { draft_source } : {}) };
      must(await supabase.from("entry_requirements").update(data as never).eq("trip_country_id", b.tripCountryId));
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The visa fee as a planned expense in the Visa category, linked to the requirement so it is added once. */
export async function addVisaFeeToBudget(tripCountryId: string): Promise<ActionResult<{ expenseId: string }>> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripCountryId);
    const tc = must(await supabase.from("trip_countries").select("trip_id, country_code, arrive_date").eq("id", id).single());
    const req = must(await supabase.from("entry_requirements").select("*").eq("trip_country_id", id).single()) as { fee: number | null; fee_currency: string | null; requirement_type: string; applied_on: string | null; application_ref?: string | null; expense_id?: string | null };
    if (!("expense_id" in req)) throw new Error(MIGRATION_027);
    if (req.expense_id) throw new Error("The fee is already in the budget.");
    if (!req.fee || req.fee <= 0) throw new Error("Enter the fee first.");
    const settings = mustMaybe(await supabase.from("settings").select("base_currency").maybeSingle());
    const base = settings?.base_currency ?? "USD";
    const currency = req.fee_currency ?? base;
    const fx = currency === base ? 1 : (rateToBase(await getRates(base), currency) ?? 1);
    const label = REQUIREMENT_META[req.requirement_type as keyof typeof REQUIREMENT_META]?.label ?? "Visa";
    const expense = must(
      await supabase
        .from("expenses")
        .insert({
          trip_id: tc.trip_id,
          trip_country_id: id,
          date: req.applied_on ?? todayIso(),
          title: `${countryName(tc.country_code)} ${label}${req.application_ref ? `\nApplication ${req.application_ref}` : ""}`,
          category: "visa",
          kind: "planned",
          amount: round2(req.fee),
          currency,
          fx_rate: fx,
          amount_base: round2(req.fee * fx),
        })
        .select("id")
        .single(),
    );
    must(await supabase.from("entry_requirements").update({ expense_id: expense.id } as never).eq("trip_country_id", id));
    refreshAll();
    return ok({ expenseId: expense.id });
  } catch (e) {
    return fail(e);
  }
}

/** Settings: turn the unverified suggestions on or off. */
export async function setVisaSuggestions(on: boolean): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const value = z.boolean().parse(on);
    const { error } = await supabase.from("settings").upsert({ user_id: user.id, visa_suggestions: value } as never, { onConflict: "user_id" });
    if (isMissingSchema(error)) throw new Error(MIGRATION_027);
    must({ data: null, error });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
