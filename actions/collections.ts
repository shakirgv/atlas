"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { BUILTIN_COLLECTIONS, ITEM_STATUSES, type BuiltinCollection } from "@/lib/collections";
import { BUILTIN_ITEMS, placeSuggestions } from "@/lib/server/collections";
import { fail, isMissingSchema, MIGRATION_033, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import type { ServerSupabase } from "@/lib/supabase/server";

const explain = (e: unknown) => (e && typeof e === "object" && "code" in e && isMissingSchema(e as { code?: string }) ? MIGRATION_033() : null);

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

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("errors.server.collections.useADateLike2026") });
const optId = z.uuid().nullish().transform((v) => v ?? null);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const itemFields = z.object({
  status: z.enum(ITEM_STATUSES).nullable(),
  visited_on: isoDate.nullish().transform((v) => v ?? null),
  place_id: optId,
  memory_id: optId,
  trip_id: optId,
  note: optText(2000),
});
export type CollectionItemFields = z.input<typeof itemFields>;

const builtinSchema = z.enum(BUILTIN_COLLECTIONS);

type Supa = ServerSupabase;

/** The linked place, memory and trip must be mine: a row another account can't see doesn't come back. */
async function checkLinks(supabase: Supa, f: { place_id: string | null; memory_id: string | null; trip_id: string | null }) {
  const own = async (table: "places" | "memories" | "trips", id: string | null, label: string) => {
    if (!id) return;
    const res = await supabase.from(table).select("id").eq("id", id).maybeSingle();
    if (res.error) throw new Error(res.error.message);
    if (!res.data) throw new Error(tr("errors.server.collections.thatIsnTAvailableAny", { kind: label }));
  };
  await Promise.all([own("places", f.place_id, "place"), own("memories", f.memory_id, "memory"), own("trips", f.trip_id, "trip")]);
}

function builtinItem(collection: BuiltinCollection, key: string) {
  const item = BUILTIN_ITEMS[collection].find((i) => i.key === key);
  if (!item) throw new Error(tr("errors.server.collections.thatItemIsnTIn"));
  return item;
}

/** Writes the row of a built-in item: updates it when there is one, else adds it. */
async function writeBuiltin(supabase: Supa, collection: BuiltinCollection, key: string, patch: Record<string, unknown>) {
  const cur = check(await supabase.from("collection_items").select("id").eq("builtin", collection).eq("item_key", key).maybeSingle());
  const stamp = new Date().toISOString();
  if (cur) check(await supabase.from("collection_items").update({ ...patch, updated_at: stamp }).eq("id", cur.id).select("id").single());
  else check(await supabase.from("collection_items").insert({ builtin: collection, item_key: key, ...patch }).select("id").single());
}

/** Status, visit date, links and note of a UNESCO site, capital or wonder. */
export async function saveBuiltinItem(collection: BuiltinCollection, key: string, input: CollectionItemFields): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const c = builtinSchema.parse(collection);
    builtinItem(c, z.string().max(64).parse(key));
    const f = itemFields.parse(input);
    await checkLinks(supabase, f);
    await writeBuiltin(supabase, c, key, { ...f, visited_on: f.status === "visited" ? f.visited_on : null });
    refreshAll();
    return ok();
  });
}

const evidenceSchema = z.object({ kind: z.enum(["place", "memory", "city"]), id: z.uuid(), date: isoDate.nullable(), tripId: z.uuid().nullable() });

/**
 * "Did you visit…?": Yes marks it Visited on the evidence's date, linked to the place or memory and its trip.
 * No is remembered, so it isn't asked again.
 */
export async function answerSuggestion(collection: BuiltinCollection, key: string, yes: boolean, evidence: z.input<typeof evidenceSchema> | null): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const c = builtinSchema.parse(collection);
    builtinItem(c, z.string().max(64).parse(key));
    if (!yes) {
      await writeBuiltin(supabase, c, key, { dismissed_at: new Date().toISOString() });
      refreshAll();
      return ok();
    }
    const e = evidence ? evidenceSchema.parse(evidence) : null;
    // From the place drawer: the visit date and trip come from the place's city.
    if (e?.kind === "place" && (!e.date || !e.tripId)) {
      const place = check(await supabase.from("places").select("city_id").eq("id", e.id).maybeSingle());
      const city = place ? check(await supabase.from("cities").select("arrive_date, trip_country_id").eq("id", place.city_id).maybeSingle()) : null;
      const stay = city ? check(await supabase.from("trip_countries").select("trip_id, arrive_date").eq("id", city.trip_country_id).maybeSingle()) : null;
      e.date ??= city?.arrive_date ?? stay?.arrive_date ?? null;
      e.tripId ??= stay?.trip_id ?? null;
    }
    const links = { place_id: e?.kind === "place" ? e.id : null, memory_id: e?.kind === "memory" ? e.id : null, trip_id: e?.tripId ?? null };
    await checkLinks(supabase, links);
    await writeBuiltin(supabase, c, key, { status: "visited", visited_on: e?.date ?? null, ...links, dismissed_at: null });
    refreshAll();
    return ok();
  });
}

/** The place drawer's "Did you visit…?" for a Visited place at a UNESCO site or a wonder. */
export async function placeCollectionPrompt(placeId: string): Promise<ActionResult<{ collection: BuiltinCollection; key: string; name: string }[]>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("places").select("id, lat, lng, status").eq("id", z.uuid().parse(placeId)).maybeSingle();
    if (res.error || !res.data) return ok([]);
    return ok(await placeSuggestions(supabase, res.data));
  } catch (e) {
    return fail(e);
  }
}

// ---------- my own collections ----------

const collectionSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("errors.server.collections.giveTheCollectionAName") }).max(80),
  icon: optText(16),
  description: optText(500),
});
export type CollectionInput = z.input<typeof collectionSchema>;

export async function createCollection(input: CollectionInput): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const data = collectionSchema.parse(input);
    const last = check(await supabase.from("collections").select("order_index").order("order_index", { ascending: false }).limit(1));
    const row = check(await supabase.from("collections").insert({ ...data, order_index: (last[0]?.order_index ?? -1) + 1 }).select("id").single());
    refreshAll();
    return ok({ id: row.id });
  });
}

export async function updateCollection(id: string, input: CollectionInput): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    check(await supabase.from("collections").update(collectionSchema.parse(input)).eq("id", z.uuid().parse(id)).select("id").single());
    refreshAll();
    return ok();
  });
}

/** Deletes a collection of mine with its items. */
export async function deleteCollection(id: string): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    check(await supabase.from("collections").delete().eq("id", z.uuid().parse(id)).select("id"));
    refreshAll();
    return ok();
  });
}

/** My collections in this order. */
export async function reorderCollections(ids: string[]): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).max(500).parse(ids);
    await Promise.all(list.map(async (id, i) => check(await supabase.from("collections").update({ order_index: i }).eq("id", id).select("id"))));
    refreshAll();
    return ok();
  });
}

const customItemSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("errors.server.collections.giveTheItemAName") }).max(200),
  country_code: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  lat: z.number().min(-90).max(90).nullish().transform((v) => v ?? null),
  lng: z.number().min(-180).max(180).nullish().transform((v) => v ?? null),
  /** From an Atlas place, or a location search result's id. */
  source: z.string().max(60).nullish(),
});
export type CustomItemInput = z.input<typeof customItemSchema> & CollectionItemFields;

async function ownCollection(supabase: Supa, id: string) {
  const res = check(await supabase.from("collections").select("id").eq("id", z.uuid().parse(id)).maybeSingle());
  if (!res) throw new Error(tr("errors.server.collections.thatCollectionIsnTAvailable"));
}

/** Adds an item to a collection of mine: an Atlas place or a searched location. */
export async function addCustomItem(collectionId: string, input: CustomItemInput): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    await ownCollection(supabase, collectionId);
    const { source, ...item } = customItemSchema.parse(input);
    const f = itemFields.parse(input);
    await checkLinks(supabase, f);
    const key = f.place_id ? `place:${f.place_id}` : source ? `geo:${source}` : `item:${crypto.randomUUID()}`;
    const dup = check(await supabase.from("collection_items").select("id").eq("collection_id", collectionId).eq("item_key", key).maybeSingle());
    if (dup) throw new Error(tr("errors.server.collections.thatSAlreadyInThis"));
    const last = check(await supabase.from("collection_items").select("order_index").eq("collection_id", collectionId).order("order_index", { ascending: false }).limit(1));
    const row = check(
      await supabase
        .from("collection_items")
        .insert({ collection_id: collectionId, item_key: key, ...item, ...f, visited_on: f.status === "visited" ? f.visited_on : null, order_index: (last[0]?.order_index ?? -1) + 1 })
        .select("id")
        .single(),
    );
    refreshAll();
    return ok({ id: row.id });
  });
}

/** Status, visit date, links and note of an item of my own collection, and its name. */
export async function saveCustomItem(id: string, input: CollectionItemFields & { name?: string }): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const f = itemFields.parse(input);
    await checkLinks(supabase, f);
    const name = input.name === undefined ? {} : { name: z.string().trim().min(1, { error: () => tr("errors.server.collections.giveTheItemAName") }).max(200).parse(input.name) };
    check(
      await supabase
        .from("collection_items")
        .update({ ...f, ...name, visited_on: f.status === "visited" ? f.visited_on : null, updated_at: new Date().toISOString() })
        .eq("id", z.uuid().parse(id))
        .not("collection_id", "is", null)
        .select("id")
        .single(),
    );
    refreshAll();
    return ok();
  });
}

export async function removeCustomItem(id: string): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    check(await supabase.from("collection_items").delete().eq("id", z.uuid().parse(id)).not("collection_id", "is", null).select("id"));
    refreshAll();
    return ok();
  });
}

/** The items of a collection of mine in this order. */
export async function reorderCustomItems(collectionId: string, ids: string[]): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    await ownCollection(supabase, collectionId);
    const list = z.array(z.uuid()).max(2000).parse(ids);
    await Promise.all(list.map(async (id, i) => check(await supabase.from("collection_items").update({ order_index: i }).eq("id", id).eq("collection_id", collectionId).select("id"))));
    refreshAll();
    return ok();
  });
}
