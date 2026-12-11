"use server";
import { tr } from "@/lib/i18n";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail, isMissingSchema, must, ok } from "@/actions/_util";
import { extract } from "@/lib/ai/client";
import type { Json } from "@/lib/database.types";
import { detailsSchema, extrasOf } from "@/lib/booking-model";
import { insuranceDetailsSchema, migration030 } from "@/lib/document-details";
import { languageName } from "@/lib/language/catalog";
import { medicalCardSchema, medicalTranslationSchema, readMedicalCard, type MedicalCard, type MedicalTranslation } from "@/lib/medical";
import { MAX_EMERGENCY_CONTACTS, emergencyContactSchema, mergePrefs, readPrefs, type EmergencyContact } from "@/lib/prefs";
import { LOST_PASSPORT_STEPS } from "@/lib/sos";
import type { ActionResult, Booking } from "@/lib/types";
import { assertDocumentOpen, getVaultState } from "@/lib/vault";
import { VAULT_LOCKED } from "@/lib/vault-mask";

const uuid = z.string().uuid();
const lang = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { error: () => tr("errors.server.language.unknownLanguage") });

/** Writes one prefs patch, validated by the caller first so a bad value is an error, not a silent reset. */
async function writePrefs(patch: Parameters<typeof mergePrefs>[1]) {
  const { supabase, user } = await requireUser();
  const { data: row, error } = await supabase.from("settings").select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (row && !("prefs" in row)) throw new Error(tr("errors.server.safety.oneMoreSqlStepRun"));
  const next = mergePrefs(readPrefs((row as { prefs?: unknown } | null)?.prefs), patch);
  must(await supabase.from("settings").upsert({ user_id: user.id, prefs: next as unknown as Json } as never, { onConflict: "user_id" }));
  return next;
}

/** Settings → Safety: the people at home to call. Replaces the whole list. */
export async function saveEmergencyContacts(contacts: EmergencyContact[]): Promise<ActionResult<EmergencyContact[]>> {
  try {
    const list = z.array(emergencyContactSchema).max(MAX_EMERGENCY_CONTACTS, { error: () => tr("errors.server.safety.upToContacts", { max: MAX_EMERGENCY_CONTACTS }) }).parse(contacts);
    const next = await writePrefs({ safety: { contacts: list } });
    revalidatePath("/settings", "layout");
    return ok(next.safety.contacts);
  } catch (e) {
    return fail(e);
  }
}

/** The lost-passport checklist of a trip: one step ticked or unticked. */
export async function saveSosChecklist(tripId: string, state: Record<string, boolean>): Promise<ActionResult> {
  try {
    const id = uuid.parse(tripId);
    const clean = Object.fromEntries(LOST_PASSPORT_STEPS.filter((s) => typeof state[s] === "boolean").map((s) => [s, state[s]!]));
    const { supabase } = await requireUser();
    const { data } = await supabase.from("settings").select("*").maybeSingle();
    const current = readPrefs((data as { prefs?: unknown } | null)?.prefs).sos.checklists;
    await writePrefs({ sos: { checklists: { ...current, [id]: clean } } });
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The vault must exist and be open for anything medical. */
async function assertVaultOpen() {
  const vault = await getVaultState();
  if (!vault.hasPin) throw new Error(tr("errors.server.safety.setAPinInSettings"));
  if (!vault.unlocked) throw new Error(VAULT_LOCKED);
}

export async function getMedicalCard(): Promise<ActionResult<MedicalCard>> {
  try {
    const { supabase } = await requireUser();
    await assertVaultOpen();
    const res = await supabase.from("medical_cards").select("*").maybeSingle();
    if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    return ok(readMedicalCard(res.data));
  } catch (e) {
    return fail(e);
  }
}

/** Turns the card on or off and saves its fields. A changed field drops a translation that no longer matches. */
export async function saveMedicalCard(input: { enabled: boolean; fields: MedicalCard["fields"] }): Promise<ActionResult<MedicalCard>> {
  try {
    const { supabase, user } = await requireUser();
    await assertVaultOpen();
    const d = medicalCardSchema.parse(input);
    const prev = await supabase.from("medical_cards").select("*").maybeSingle();
    if (prev.error) throw new Error(isMissingSchema(prev.error) ? migration030() : prev.error.message);
    const before = readMedicalCard(prev.data);
    const same = JSON.stringify(before.fields.map((f) => [f.id, f.label, f.value])) === JSON.stringify(d.fields.map((f) => [f.id, f.label, f.value]));
    const res = await supabase
      .from("medical_cards")
      .upsert({ user_id: user.id, enabled: d.enabled, fields: d.fields as unknown as Json, translation: (same ? before.translation : null) as unknown as Json, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("*")
      .single();
    if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    return ok(readMedicalCard(res.data));
  } catch (e) {
    return fail(e);
  }
}

const aiFields = z.object({ fields: z.array(z.object({ id: z.string(), label: z.string().max(120), value: z.string().max(1000) })).max(12) });

/**
 * AI translation of the medical card's filled fields into a language. Called only when I press
 * "Translate with AI" and confirm what is sent. Nothing is saved: I check it first.
 */
export async function translateMedicalCard(language: string, fieldIds: string[]): Promise<ActionResult<MedicalTranslation>> {
  try {
    const { supabase } = await requireUser();
    await assertVaultOpen();
    const code = lang.parse(language);
    const res = await supabase.from("medical_cards").select("*").maybeSingle();
    if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    const ids = new Set(z.array(z.string()).max(12).parse(fieldIds));
    const fields = readMedicalCard(res.data).fields.filter((f) => ids.has(f.id) && f.value.trim());
    if (!fields.length) throw new Error(tr("errors.server.safety.fillInAFieldTo"));
    const name = languageName(code);
    const out = await extract(supabase, { text: JSON.stringify(fields.map(({ id, label, value }) => ({ id, label, value }))) }, aiFields, {
      feature: "language",
      instructions: `Translate this traveller's medical card for a medic into ${name} (${code}), in its native script. Keep each id. Translate both the label and the value; keep names, numbers, phone numbers and drug names as they are. Do not add, remove or interpret anything.`,
    });
    const byId = new Map(out.fields.map((f) => [f.id, f]));
    return ok({ language: code, source: "ai", fields: fields.map((f) => ({ id: f.id, label: byId.get(f.id)?.label ?? "", value: byId.get(f.id)?.value ?? "" })) });
  } catch (e) {
    return fail(e);
  }
}

/** Saves a translation I wrote or confirmed, or removes it (null). */
export async function saveMedicalTranslation(translation: MedicalTranslation | null): Promise<ActionResult<MedicalCard>> {
  try {
    const { supabase, user } = await requireUser();
    await assertVaultOpen();
    const t = translation === null ? null : medicalTranslationSchema.parse(translation);
    const res = await supabase
      .from("medical_cards")
      .upsert({ user_id: user.id, translation: t as unknown as Json, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("*")
      .single();
    if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    return ok(readMedicalCard(res.data));
  } catch (e) {
    return fail(e);
  }
}

const target = z.object({ kind: z.enum(["stay", "place"]), id: uuid });
export type LocalAddress = { local: string; translit: string | null };

async function addressOf(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], t: z.infer<typeof target>) {
  if (t.kind === "stay") {
    const b = must(await supabase.from("bookings").select("*").eq("id", t.id).single()) as Booking;
    return { name: b.title, address: b.to_label ?? "" };
  }
  const p = must(await supabase.from("places").select("name, address").eq("id", t.id).single());
  return { name: p.name, address: p.address ?? "" };
}

/** "Translate with AI": the address in the local language and script, with a transliteration. Nothing is saved. */
export async function translateAddress(input: { kind: "stay" | "place"; id: string; language: string }): Promise<ActionResult<LocalAddress>> {
  try {
    const { supabase } = await requireUser();
    const t = target.parse(input);
    const code = lang.parse(input.language);
    const { name, address } = await addressOf(supabase, t);
    if (!address.trim()) throw new Error(tr("errors.server.safety.addTheAddressFirst"));
    const name2 = languageName(code);
    const out = await extract(supabase, { text: `${name}\n${address}` }, z.object({ local: z.string().min(1).max(400), translit: z.string().max(400).nullable() }), {
      feature: "language",
      instructions: `Write this place's name and street address the way a local taxi driver would read it, in ${name2} (${code}) in its native script and local address order ("local"), and a simple Latin transliteration of that ("translit", null if the script is Latin). Keep house numbers. Don't invent missing parts.`,
    });
    return ok({ local: out.local.trim(), translit: out.translit?.trim() || null });
  } catch (e) {
    return fail(e);
  }
}

/** Saves the local-language address I typed or confirmed (empty clears it). */
export async function saveLocalAddress(input: { kind: "stay" | "place"; id: string; local: string; translit: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const t = target.parse(input);
    const local = z.string().trim().max(400).parse(input.local) || null;
    const translit = z.string().trim().max(400).nullable().parse(input.translit) || null;
    if (t.kind === "stay") {
      const b = must(await supabase.from("bookings").select("*").eq("id", t.id).single()) as Booking;
      const details = detailsSchema.parse({ ...extrasOf(b).details, local_address: local, local_translit: translit });
      must(await supabase.from("bookings").update({ details: details as unknown as Json }).eq("id", t.id));
    } else {
      const res = await supabase.from("places").update({ local_address: local, local_translit: translit }).eq("id", t.id);
      if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    }
    revalidatePath("/bookings");
    revalidatePath("/places");
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Insurance: insurer and 24/7 hotline, kept with the document (its policy number is the reference). */
export async function saveInsuranceDetails(documentId: string, input: { insurer: string | null; hotline: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = uuid.parse(documentId);
    const doc = must(await supabase.from("documents").select("*").eq("id", id).single());
    await assertDocumentOpen(doc);
    const d = insuranceDetailsSchema.parse({ insurer: input.insurer?.trim() || null, hotline: input.hotline?.trim() || null });
    const res = await supabase.from("documents").update({ details: { ...(((doc as { details?: unknown }).details as object) ?? {}), ...d } as unknown as Json }).eq("id", id);
    if (res.error) throw new Error(isMissingSchema(res.error) ? migration030() : res.error.message);
    revalidatePath("/documents");
    return ok();
  } catch (e) {
    return fail(e);
  }
}
