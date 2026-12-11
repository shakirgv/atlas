"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { extract } from "@/lib/ai/client";
import { countryName } from "@/lib/countries";
import { aiDishListSchema, aiDishSchema, DISH_CATEGORIES, DISH_FLAGS, DISH_STATUSES, findDishDuplicate, splitDuplicates, suggestInstructions, tidyAiDish, type AiDish } from "@/lib/food";
import { cleanupEntityPhotos } from "@/lib/storage";
import { fail, isMissingSchema, MIGRATION_034, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import type { ServerSupabase } from "@/lib/supabase/server";

const explain = (e: unknown) => (e && typeof e === "object" && "code" in e && isMissingSchema(e as { code?: string }) ? MIGRATION_034() : null);

async function guard<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    const m = explain(e);
    return m ? { ok: false, error: m } : fail(e);
  }
}

/** Throws the Supabase error as is, so a missing table can be told apart. */
function check<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw res.error;
  return res.data as NonNullable<T>;
}

type Supa = ServerSupabase;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("errors.server.collections.useADateLike2026") });
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optId = z.uuid().nullish().transform((v) => v ?? null);
const countryCode = z
  .string()
  .regex(/^[A-Za-z]{2}$/, { error: () => tr("validation.pickCountry") })
  .transform((v) => v.toUpperCase());

const dishSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("errors.server.food.giveTheDishAName") }).max(120),
  local_name: optText(120),
  transliteration: optText(120),
  country_code: countryCode,
  category: z.enum(DISH_CATEGORIES),
  description: optText(500),
  flags: z.array(z.enum(DISH_FLAGS)).max(6).default([]),
  status: z.enum(DISH_STATUSES),
  tried_on: isoDate.nullish().transform((v) => v ?? null),
  city_id: optId,
  city_name: optText(120),
  place_id: optId,
  rating: z.number().int().min(1).max(5).nullish().transform((v) => v ?? null),
  price: z.number().min(0, { error: () => tr("errors.server.food.thePriceCanTBe") }).max(1_000_000).nullish().transform((v) => v ?? null),
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/, { error: () => tr("validation.currencyCode") })
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  notes: optText(2000),
});
export type DishInput = z.input<typeof dishSchema>;

/**
 * The linked city and place must be mine; a place without a city brings its city. The trip comes from the city.
 * A To-try dish keeps no tried date and no rating.
 */
async function normalize(supabase: Supa, d: z.output<typeof dishSchema>) {
  let cityId = d.city_id;
  if (d.place_id) {
    const place = check(await supabase.from("places").select("id, city_id").eq("id", d.place_id).maybeSingle());
    if (!place) throw new Error(tr("errors.server.food.thatPlaceIsnTAvailable"));
    cityId ??= place.city_id;
    if (place.city_id !== cityId) throw new Error(tr("errors.server.food.thatPlaceIsInAnother"));
  }
  let tripId: string | null = null;
  let cityName = d.city_name;
  if (cityId) {
    const city = check(await supabase.from("cities").select("id, name, trip_country_id").eq("id", cityId).maybeSingle());
    if (!city) throw new Error(tr("errors.server.food.thatCityIsnTAvailable"));
    const stay = check(await supabase.from("trip_countries").select("trip_id").eq("id", city.trip_country_id).maybeSingle());
    tripId = stay?.trip_id ?? null;
    cityName = null;
  }
  const tried = d.status === "tried";
  return { ...d, city_id: cityId, city_name: cityName, trip_id: tripId, tried_on: tried ? d.tried_on : null, rating: tried ? d.rating : null, flags: [...new Set(d.flags)] };
}

/** The same dish (fuzzy name, same country) already on my list. */
async function duplicateOf(supabase: Supa, d: { name: string; local_name: string | null; transliteration: string | null; country_code: string }, exceptId?: string) {
  const rows = check(await supabase.from("dishes").select("id, name, local_name, transliteration, country_code").eq("country_code", d.country_code));
  return findDishDuplicate(d, rows, exceptId);
}

const duplicateError = (name: string, of: string, code: string) => `“${name}” looks like ${of}, already on your ${countryName(code)} list.`;

/** Adds a dish. A duplicate (fuzzy name, same country) is refused unless `allowDuplicate`. */
export async function createDish(input: DishInput, opts: { allowDuplicate?: boolean } = {}): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const d = await normalize(supabase, dishSchema.parse(input));
    if (!opts.allowDuplicate) {
      const dup = await duplicateOf(supabase, d);
      if (dup) throw new Error(duplicateError(d.name, dup.name, d.country_code));
    }
    const row = check(await supabase.from("dishes").insert({ ...d, source: "manual" }).select("id").single());
    refreshAll();
    return ok({ id: row.id });
  });
}

export async function updateDish(id: string, input: DishInput, opts: { allowDuplicate?: boolean } = {}): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    const d = await normalize(supabase, dishSchema.parse(input));
    if (!opts.allowDuplicate) {
      const dup = await duplicateOf(supabase, d, did);
      if (dup) throw new Error(duplicateError(d.name, dup.name, d.country_code));
    }
    check(await supabase.from("dishes").update({ ...d, updated_at: new Date().toISOString() }).eq("id", did).select("id").single());
    refreshAll();
    return ok();
  });
}

const triedSchema = z.object({
  tried_on: isoDate,
  city_id: optId,
  city_name: optText(120),
  place_id: optId,
  rating: z.number().int().min(1).max(5).nullish().transform((v) => v ?? null),
  price: z.number().min(0, { error: () => tr("errors.server.food.thePriceCanTBe") }).max(1_000_000).nullish().transform((v) => v ?? null),
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/, { error: () => tr("validation.currencyCode") })
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  notes: optText(2000),
});
export type TriedInput = z.input<typeof triedSchema>;

/** "Tried it": the date, city, place, rating, price and note of a dish on my list. A note is added to any already there. */
export async function markTried(id: string, input: TriedInput): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    const t = triedSchema.parse(input);
    const cur = check(await supabase.from("dishes").select("*").eq("id", did).maybeSingle());
    if (!cur) throw new Error(tr("errors.server.food.thatDishIsnTAvailable"));
    const notes = t.notes ? (cur.notes?.trim() && !cur.notes.includes(t.notes) ? `${cur.notes.trim()}\n\n${t.notes}` : t.notes) : cur.notes;
    // What the sheet leaves empty keeps what the dish already had (a price noted while it was To try, say).
    const d = await normalize(
      supabase,
      dishSchema.parse({
        ...cur,
        flags: cur.flags ?? [],
        status: "tried",
        tried_on: t.tried_on,
        rating: t.rating ?? cur.rating,
        city_id: t.city_id ?? (t.city_name ? null : cur.city_id),
        city_name: t.city_id ? null : (t.city_name ?? cur.city_name),
        place_id: t.place_id ?? (t.city_id && t.city_id !== cur.city_id ? null : cur.place_id),
        price: t.price ?? (cur.price == null ? null : Number(cur.price)),
        currency: t.price != null ? t.currency : cur.currency,
        notes,
      }),
    );
    check(await supabase.from("dishes").update({ ...d, updated_at: new Date().toISOString() }).eq("id", did).select("id").single());
    refreshAll();
    return ok();
  });
}

/**
 * "Dish" in Quick add and "Add a dish you tried" in the memory composer: a dish I just tried. When it is already on
 * my To-try list (fuzzy name, same country), that one is marked Tried instead of adding a twin.
 */
export async function logDish(input: DishInput): Promise<ActionResult<{ id: string; mergedInto: string | null }>> {
  return guard<{ id: string; mergedInto: string | null }>(async () => {
    const { supabase } = await requireUser();
    const d = await normalize(supabase, dishSchema.parse({ ...input, status: "tried" }));
    if (!d.tried_on) throw new Error(tr("errors.server.food.pickTheDayYouTried"));
    const dup = await duplicateOf(supabase, d);
    if (dup) {
      const cur = check(await supabase.from("dishes").select("status, tried_on").eq("id", dup.id).single());
      if (cur.status === "tried") throw new Error(tr("errors.server.food.isAlreadyOnYourList", { name: dup.name, hasDate: cur.tried_on ? "yes" : "no", date: cur.tried_on ?? "" }));
      const res = await markTried(dup.id, { tried_on: d.tried_on, city_id: d.city_id, city_name: d.city_name, place_id: d.place_id, rating: d.rating, price: d.price, currency: d.currency, notes: d.notes });
      if (!res.ok) throw new Error(res.error);
      return ok({ id: dup.id, mergedInto: dup.name });
    }
    const row = check(await supabase.from("dishes").insert({ ...d, source: "manual" }).select("id").single());
    refreshAll();
    return ok({ id: row.id, mergedInto: null });
  });
}

/** Back to the must-try list: the tried date and rating go, the rest stays. */
export async function markToTry(id: string): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    check(await supabase.from("dishes").update({ status: "to_try", tried_on: null, rating: null, updated_at: new Date().toISOString() }).eq("id", z.uuid().parse(id)).select("id").single());
    refreshAll();
    return ok();
  });
}

/** Deletes a dish with its photos. */
export async function deleteDish(id: string): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    await cleanupEntityPhotos(supabase, [did]);
    check(await supabase.from("dishes").delete().eq("id", did).select("id"));
    refreshAll();
    return ok();
  });
}

/** The places of a trip city, for the Tried it sheet's place picker. */
export async function dishPlaceOptions(cityId: string): Promise<ActionResult<{ id: string; name: string }[]>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("places").select("id, name").eq("city_id", z.uuid().parse(cityId)).order("name");
    if (res.error) throw new Error(res.error.message);
    return ok(res.data ?? []);
  } catch (e) {
    return fail(e);
  }
}

// ---------- AI suggestions ----------

export type DishSuggestion = AiDish & { duplicateOf: string | null };

/**
 * "Suggest dishes with AI": 10–15 iconic dishes of a country from the extraction model (cheap by default, Settings →
 * AI → Smart suggestions). Nothing is saved: they come back for review, those already on my list marked.
 */
export async function suggestDishes(code: string): Promise<ActionResult<DishSuggestion[]>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const cc = countryCode.parse(code);
    const name = countryName(cc);
    if (!name || name === cc) throw new Error(tr("validation.pickCountry"));
    // Before 034_food.sql this throws the missing table, and the guard says which file to run.
    const existing = check(await supabase.from("dishes").select("id, name, local_name, transliteration, country_code").eq("country_code", cc));
    const out = await extract(
      supabase,
      { text: existing.length ? `Dishes already saved for ${name} (skip these):\n${existing.map((d) => d.name).join("\n")}` : `No dishes saved yet for ${name}.` },
      aiDishListSchema,
      { feature: "suggestions", instructions: suggestInstructions(name, cc) },
    );
    const drafts = out.dishes.map(tidyAiDish).map((d) => ({ ...d, country_code: cc }));
    const { fresh, duplicates } = splitDuplicates(drafts, existing);
    const strip = ({ country_code: _c, ...d }: (typeof drafts)[number]) => d;
    // Fresh ones first, at most 15 of them; those already on my list after, so the review says why they're out.
    return ok([...fresh.slice(0, 15).map((d) => ({ ...strip(d), duplicateOf: null })), ...duplicates.map((x) => ({ ...strip(x.draft), duplicateOf: x.of }))]);
  });
}

/** Saves the AI suggestions I ticked, as To try. Duplicates are skipped, not saved twice. */
export async function saveSuggestedDishes(code: string, picked: AiDish[]): Promise<ActionResult<{ added: number; skipped: number }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const cc = countryCode.parse(code);
    const list = z.array(aiDishSchema).min(1, { error: () => tr("errors.server.food.tickAtLeastOneDish") }).max(20).parse(picked).map(tidyAiDish);
    const existing = check(await supabase.from("dishes").select("id, name, local_name, transliteration, country_code").eq("country_code", cc));
    const { fresh, duplicates } = splitDuplicates(
      list.map((d) => ({ ...d, country_code: cc })),
      existing,
    );
    if (fresh.length) check(await supabase.from("dishes").insert(fresh.map((d) => ({ ...d, status: "to_try", source: "ai" }))).select("id"));
    refreshAll();
    return ok({ added: fresh.length, skipped: duplicates.length });
  });
}
