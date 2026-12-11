"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail, isMissingSchema, must, ok, refreshAll } from "@/actions/_util";
import { BAG_KINDS, CATEGORY_ICONS, GENERAL, ITEM_STATES, isBeforeYouGo, nameOf, parsePrefs, parseQuantity, quantityOf, stateFields, type PackingPrefs } from "@/lib/packing";
import { parseTemplateItems, templateConditionsSchema, templateItemSchema } from "@/lib/packing-templates";
import { insertPackingRows, type NewPackingRow } from "@/lib/server/packing-rows";
import type { Database, Json } from "@/lib/database.types";
import type { ActionResult, PackingItem } from "@/lib/types";

const MIGRATION_023 = () => tr("errors.sqlStep", { file: "supabase/migrations/023_packing.sql" });
const PARTLY_023 = () => tr("errors.sqlStepPackingPartly", { file: "supabase/migrations/023_packing.sql" });

type Db = Awaited<ReturnType<typeof requireUser>>["supabase"];

const id = z.uuid();
const ids = z.array(z.uuid()).min(1).max(500);
const label = z.string().trim().min(1, { error: () => tr("errors.server.packing.nameTheItem") }).max(120);
const category = z.string().trim().min(1, { error: () => tr("errors.server.packing.nameTheCategory") }).max(40);

const newItemSchema = z.object({
  label,
  category,
  quantity: z.number().int().min(1).max(999).optional(),
  bookingId: z.uuid().nullish(),
  toBuy: z.boolean().optional(),
});

/** Columns every database has: changing only these works before 023 runs. */
const CORE = new Set(["label", "category", "packed", "order_index"]);

/** Updates rows, with the time of the change for offline sync. Before 023 only core fields can change. */
type ItemPatch = Database["public"]["Tables"]["packing_items"]["Update"];

async function updateItems(supabase: Db, rowIds: string[], patch: ItemPatch) {
  const res = await supabase.from("packing_items").update({ ...patch, updated_at: new Date().toISOString() }).in("id", rowIds);
  if (!res.error) return;
  if (!isMissingSchema(res.error)) throw new Error(res.error.message);
  const core = Object.fromEntries(Object.entries(patch).filter(([k]) => CORE.has(k))) as ItemPatch;
  if (Object.keys(core).length !== Object.keys(patch).length) throw new Error(MIGRATION_023());
  must(await supabase.from("packing_items").update(core).in("id", rowIds));
}

/** Adds items to a trip's list. "Wool socks x5" becomes 5 × "Wool socks". Names already on the list are skipped. */
export async function addPackingItems(tripId: string, items: z.input<typeof newItemSchema>[]): Promise<ActionResult<{ added: number; warning?: string }>> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const list = z.array(newItemSchema).min(1).max(300).parse(items);
    const existing = must(await supabase.from("packing_items").select("*").eq("trip_id", tid));
    const have = new Set(existing.map((e) => nameOf(e).toLowerCase()));
    let next = existing.reduce((m, e) => Math.max(m, e.order_index), -1) + 1;
    const rows: NewPackingRow[] = [];
    for (const i of list) {
      const parsed = i.quantity ? { label: i.label, quantity: i.quantity } : parseQuantity(i.label);
      const key = parsed.label.toLowerCase();
      if (have.has(key)) continue;
      have.add(key);
      rows.push({ trip_id: tid, label: parsed.label, category: i.category, order_index: next++, quantity: parsed.quantity, booking_id: i.bookingId ?? null, to_buy: i.toBuy ?? false });
    }
    const { full } = await insertPackingRows(supabase, rows);
    refreshAll();
    return ok({ added: rows.length, ...(full || rows.every((r) => (r.quantity ?? 1) === 1 && !r.booking_id && !r.to_buy) ? {} : { warning: PARTLY_023() }) });
  } catch (e) {
    return fail(e);
  }
}

export async function togglePacked(itemId: string, packed: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    await updateItems(supabase, [id.parse(itemId)], { packed: z.boolean().parse(packed) });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** To buy → Ready → Packed, for one item or several ("Check all"). */
export async function setItemState(itemIds: string[], state: (typeof ITEM_STATES)[number]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const list = ids.parse(itemIds);
    const s = z.enum(ITEM_STATES as [string, ...string[]]).parse(state) as (typeof ITEM_STATES)[number];
    const f = stateFields(s);
    // Before 023 there is no "to buy": ready and packed still work.
    await updateItems(supabase, list, s === "to_buy" ? f : { packed: f.packed, ...(f.packed ? {} : { to_buy: false }) }).catch(async (e) => {
      if (s === "to_buy" || (e as Error).message !== MIGRATION_023()) throw e;
      await updateItems(supabase, list, { packed: f.packed });
    });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Return packing ticks, apart from "packed" for the way out. */
export async function setReturnPacked(itemIds: string[], packed: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    await updateItems(supabase, ids.parse(itemIds), { return_packed: z.boolean().parse(packed) });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const patchSchema = z
  .object({
    label,
    quantity: z.number().int().min(1).max(999),
    note: z.string().trim().max(300).nullable(),
    category,
    bag_id: z.uuid().nullable(),
    weight_g: z.number().int().min(0).max(100_000).nullable(),
    booking_id: z.uuid().nullable(),
    document_id: z.uuid().nullable(),
    leave_behind: z.boolean(),
  })
  .partial();

/** Name, quantity, note, category, bag, weight, linked booking or document, "leave behind". */
export async function updatePackingItem(itemId: string, patch: z.input<typeof patchSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const p = patchSchema.parse(patch);
    if (p.note === "") p.note = null;
    await updateItems(supabase, [id.parse(itemId)], p);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Move to a category or a bag (null: out of any bag). */
export async function moveItems(itemIds: string[], to: { category?: string; bagId?: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const patch: ItemPatch = {};
    if (to.category !== undefined) patch.category = category.parse(to.category);
    if (to.bagId !== undefined) patch.bag_id = to.bagId === null ? null : id.parse(to.bagId);
    if (!Object.keys(patch).length) return ok();
    await updateItems(supabase, ids.parse(itemIds), patch);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Saves the order of items after a drag: the ids in their new order. */
export async function reorderItems(tripId: string, orderedIds: string[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const list = ids.parse(orderedIds);
    const rows = must(await supabase.from("packing_items").select("id, order_index").eq("trip_id", tid));
    const slots = rows.filter((r) => list.includes(r.id)).map((r) => r.order_index).sort((a, b) => a - b);
    // The dragged rows keep the slots they had between them, so items elsewhere don't move.
    await Promise.all(list.map((rid, i) => (slots[i] !== undefined ? supabase.from("packing_items").update({ order_index: slots[i] }).eq("id", rid).eq("trip_id", tid) : null)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Deletes and hands back the rows, so a toast can put them back. */
export async function deletePackingItems(itemIds: string[]): Promise<ActionResult<{ rows: PackingItem[] }>> {
  try {
    const { supabase } = await requireUser();
    const list = ids.parse(itemIds);
    const rows = must(await supabase.from("packing_items").select("*").in("id", list));
    must(await supabase.from("packing_items").delete().in("id", list));
    refreshAll();
    return ok({ rows });
  } catch (e) {
    return fail(e);
  }
}

export async function deletePackingItem(itemId: string): Promise<ActionResult> {
  const res = await deletePackingItems([itemId]);
  return res.ok ? ok() : res;
}

/** Undo of a delete: the same rows back, ids included. */
export async function restorePackingItems(rows: PackingItem[]): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const list = z.array(z.object({ id: z.uuid(), trip_id: z.uuid(), label: z.string().min(1).max(120) }).loose()).min(1).max(500).parse(rows) as PackingItem[];
    must(await supabase.from("packing_items").insert(list.map((r) => ({ ...r, user_id: user.id }))));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function resetPacking(tripId: string, mode: "unpack" | "clear" | "unpack_return"): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const m = z.enum(["unpack", "clear", "unpack_return"]).parse(mode);
    if (m === "unpack") must(await supabase.from("packing_items").update({ packed: false }).eq("trip_id", tid));
    else if (m === "unpack_return") {
      const res = await supabase.from("packing_items").update({ return_packed: false }).eq("trip_id", tid);
      if (res.error) throw new Error(isMissingSchema(res.error) ? MIGRATION_023() : res.error.message);
    } else must(await supabase.from("packing_items").delete().eq("trip_id", tid));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Offline sync
// ---------------------------------------------------------------------------

const changeSchema = z.object({
  id: z.uuid(),
  field: z.enum(["packed", "to_buy", "return_packed"]),
  value: z.boolean(),
  /** When the change was made on the device, ISO. */
  at: z.iso.datetime({ offset: true }),
});
export type PackingChange = z.input<typeof changeSchema>;

/**
 * Ticks made offline, sent when back online. The newest change wins: a change older than the row's last
 * update is skipped. Returns how many were applied and skipped.
 */
export async function syncPackingChanges(changes: PackingChange[]): Promise<ActionResult<{ applied: number; skipped: number }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(changeSchema).min(1).max(1000).parse(changes);
    // Only the last change per item and field counts.
    const last = new Map<string, z.output<typeof changeSchema>>();
    for (const c of [...list].sort((a, b) => a.at.localeCompare(b.at))) last.set(`${c.id}:${c.field}`, c);
    let applied = 0;
    let skipped = 0;
    for (const c of last.values()) {
      const patch: ItemPatch = { [c.field]: c.value };
      if (c.field === "packed" && c.value) patch.to_buy = false;
      const res = await supabase
        .from("packing_items")
        .update({ ...patch, updated_at: c.at })
        .eq("id", c.id)
        .lte("updated_at", c.at)
        .select("id");
      if (res.error && isMissingSchema(res.error)) {
        if (c.field !== "packed") {
          skipped++;
          continue;
        }
        must(await supabase.from("packing_items").update({ packed: c.value }).eq("id", c.id));
        applied++;
        continue;
      }
      if (res.error) throw new Error(res.error.message);
      if (res.data?.length) applied++;
      else skipped++;
    }
    refreshAll();
    return ok({ applied, skipped });
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Categories and per-trip preferences
// ---------------------------------------------------------------------------

async function readPrefs(supabase: Db, tripId: string): Promise<PackingPrefs> {
  const res = await supabase.from("trips").select("packing_prefs").eq("id", tripId).single();
  if (res.error) throw new Error(isMissingSchema(res.error) ? MIGRATION_023() : res.error.message);
  return parsePrefs(res.data.packing_prefs);
}

async function writePrefs(supabase: Db, tripId: string, prefs: PackingPrefs) {
  const res = await supabase.from("trips").update({ packing_prefs: prefs }).eq("id", tripId);
  if (res.error) throw new Error(isMissingSchema(res.error) ? MIGRATION_023() : res.error.message);
}

export async function createCategory(tripId: string, name: string, icon: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const n = category.parse(name);
    const ic = z.enum(CATEGORY_ICONS).parse(icon);
    const prefs = await readPrefs(supabase, tid);
    if (prefs.categories.some((c) => c.name.toLowerCase() === n.toLowerCase())) throw new Error(tr("errors.server.packing.thereIsACategoryWith"));
    await writePrefs(supabase, tid, { ...prefs, categories: [...prefs.categories, { name: n, icon: ic }] });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Renames a category: its items move with it. A built-in name can be given to a custom one too. */
export async function renameCategory(tripId: string, from: string, to: string, icon?: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const a = category.parse(from);
    const b = category.parse(to);
    if (isBeforeYouGo(a)) throw new Error(tr("errors.server.packing.beforeYouGoCanT"));
    must(await supabase.from("packing_items").update({ category: b }).eq("trip_id", tid).eq("category", a));
    const prefs = await readPrefs(supabase, tid).catch(() => null);
    if (prefs) {
      const own = prefs.categories.find((c) => c.name === a);
      const ic = icon ? z.enum(CATEGORY_ICONS).parse(icon) : own?.icon;
      const categories = prefs.categories.filter((c) => c.name !== a && c.name !== b);
      if (own || ic) categories.push({ name: b, icon: ic ?? "package" });
      await writePrefs(supabase, tid, { ...prefs, categories, order: prefs.order.map((n) => (n === a ? b : n)) });
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Deletes a category. Its items move to General. */
export async function deleteCategory(tripId: string, name: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const n = category.parse(name);
    if (n === GENERAL) throw new Error(tr("errors.server.packing.generalCanTBeDeleted"));
    must(await supabase.from("packing_items").update({ category: GENERAL }).eq("trip_id", tid).eq("category", n));
    const prefs = await readPrefs(supabase, tid).catch(() => null);
    if (prefs) await writePrefs(supabase, tid, { ...prefs, categories: prefs.categories.filter((c) => c.name !== n), order: prefs.order.filter((o) => o !== n) });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function reorderCategories(tripId: string, names: string[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const order = z.array(category).max(80).parse(names);
    const prefs = await readPrefs(supabase, tid);
    await writePrefs(supabase, tid, { ...prefs, order });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Hides suggestions for this trip, or brings them all back with `null`. */
export async function dismissSuggestions(tripId: string, suggestionIds: string[] | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const prefs = await readPrefs(supabase, tid);
    const add = suggestionIds === null ? null : z.array(z.string().min(1).max(160)).max(200).parse(suggestionIds);
    await writePrefs(supabase, tid, { ...prefs, dismissed: add === null ? [] : Array.from(new Set([...prefs.dismissed, ...add])).slice(-500) });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Bags
// ---------------------------------------------------------------------------

const bagMissing = (e: { code?: string; message: string }) => new Error(isMissingSchema(e) ? MIGRATION_023() : e.message);

export async function addBag(tripId: string, name: string, kind: string = "other"): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const n = z.string().trim().min(1, { error: () => tr("errors.server.packing.nameTheBag") }).max(40).parse(name);
    const k = z.enum(BAG_KINDS as [string, ...string[]]).parse(kind);
    const existing = await supabase.from("packing_bags").select("order_index").eq("trip_id", tid);
    if (existing.error) throw bagMissing(existing.error);
    const res = await supabase.from("packing_bags").insert({ trip_id: tid, name: n, kind: k, order_index: existing.data.reduce((m, b) => Math.max(m, b.order_index), -1) + 1 });
    if (res.error) throw bagMissing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const bagPatch = z
  .object({
    name: z.string().trim().min(1, { error: () => tr("errors.server.packing.nameTheBag") }).max(40),
    booking_id: z.uuid().nullable(),
    limit_kg: z.number().min(0).max(200).nullable(),
    kind: z.enum(BAG_KINDS as [string, ...string[]]),
  })
  .partial();

export async function updateBag(bagId: string, patch: z.input<typeof bagPatch>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("packing_bags").update(bagPatch.parse(patch)).eq("id", id.parse(bagId));
    if (res.error) throw bagMissing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Deletes a bag. Its items stay on the list, in no bag. */
export async function deleteBag(bagId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("packing_bags").delete().eq("id", id.parse(bagId));
    if (res.error) throw bagMissing(res.error);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Templates and copying
// ---------------------------------------------------------------------------

const templateName = z.string().trim().min(1, { error: () => tr("errors.templateNameRequired") }).max(80);

/** The trip's list as template items, quantities included. */
const asTemplateItems = (rows: PackingItem[]) => rows.map((r) => ({ label: nameOf(r), category: r.category, ...(quantityOf(r) > 1 ? { quantity: quantityOf(r) } : {}) }));

async function insertTemplate(supabase: Db, row: { name: string; items: NonNullable<Json>; conditions?: Json }) {
  const res = await supabase.from("packing_templates").insert(row);
  if (!res.error) return;
  // Before 023 a template has no conditions: save it without.
  if (isMissingSchema(res.error) && row.conditions !== undefined) {
    must(await supabase.from("packing_templates").insert({ name: row.name, items: row.items }));
    return;
  }
  throw new Error(res.error.message);
}

export async function saveAsTemplate(tripId: string, name: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(tripId);
    const n = templateName.parse(name);
    const items = must(await supabase.from("packing_items").select("*").eq("trip_id", tid).order("order_index"));
    if (!items.length) throw new Error(tr("errors.addItemsFirst"));
    await insertTemplate(supabase, { name: n, items: asTemplateItems(items) });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const templateSchema = z.object({
  name: templateName,
  items: z.array(templateItemSchema).max(300),
  conditions: templateConditionsSchema,
});

export async function createTemplate(input: z.input<typeof templateSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const t = templateSchema.parse(input);
    await insertTemplate(supabase, t);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function updateTemplate(templateId: string, input: Partial<z.input<typeof templateSchema>>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tid = id.parse(templateId);
    const t = templateSchema.partial().parse(input);
    const res = await supabase.from("packing_templates").update(t).eq("id", tid);
    if (res.error) {
      if (!isMissingSchema(res.error)) throw new Error(res.error.message);
      if (t.conditions !== undefined) throw new Error(MIGRATION_023());
      must(await supabase.from("packing_templates").update({ name: t.name, items: t.items }).eq("id", tid));
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function duplicateTemplate(templateId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const src = must(await supabase.from("packing_templates").select("*").eq("id", id.parse(templateId)).single());
    await insertTemplate(supabase, { name: `${src.name} (copy)`.slice(0, 80), items: parseTemplateItems(src.items), conditions: src.conditions ?? {} });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTemplate(templateId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("packing_templates").delete().eq("id", id.parse(templateId)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Copies another trip's list: unpacked, with quantities and notes, without names already on this list. */
export async function copyPackingFrom(fromTripId: string, toTripId: string): Promise<ActionResult<{ copied: number }>> {
  try {
    const { supabase } = await requireUser();
    const from = id.parse(fromTripId);
    const to = id.parse(toTripId);
    if (from === to) return ok({ copied: 0 });
    const [src, dst] = await Promise.all([
      supabase.from("packing_items").select("*").eq("trip_id", from).order("order_index").then(must),
      supabase.from("packing_items").select("*").eq("trip_id", to).then(must),
    ]);
    const have = new Set(dst.map((d) => nameOf(d).toLowerCase()));
    let next = dst.reduce((m, d) => Math.max(m, d.order_index), -1) + 1;
    const rows: NewPackingRow[] = src
      .filter((s) => !have.has(nameOf(s).toLowerCase()))
      .map((s) => ({ trip_id: to, label: nameOf(s), category: s.category, order_index: next++, quantity: quantityOf(s), note: s.note ?? null, weight_g: s.weight_g ?? null, leave_behind: s.leave_behind ?? false }));
    await insertPackingRows(supabase, rows);
    refreshAll();
    return ok({ copied: rows.length });
  } catch (e) {
    return fail(e);
  }
}
