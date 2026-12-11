import { tr } from "@/lib/i18n";
import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";
import { addStop, deleteStop, reorderStops, updateStop } from "@/actions/itinerary";
import { createPlace, deletePlace } from "@/actions/places";
import { createExpense, deleteExpense, updateExpense } from "@/actions/expenses";
import { addPackingItems, deletePackingItem } from "@/actions/packing";
import { deletePhrases, savePhrases } from "@/actions/language";
import type { ExpenseInput, PlaceInput, StopInput } from "@/lib/validation";
import type { Executor } from "./engine";
import type { ExecOp, StopFields } from "./types";

/** Every write goes through the existing server actions, so their validation runs. */
function ok<T>(r: ActionResult<T>): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

function one<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  if (r.data == null) throw new Error(tr("errors.notFound"));
  return r.data;
}

const STOP_KEYS = ["title", "type", "start_time", "end_time", "place_id", "notes"] as const;

const expenseInput = (row: Record<string, unknown>): ExpenseInput => ({
  trip_id: row.trip_id as string,
  trip_country_id: (row.trip_country_id as string | null) ?? null,
  city_id: (row.city_id as string | null) ?? null,
  date: row.date as string,
  title: (row.title as string | null) ?? null,
  category: row.category as ExpenseInput["category"],
  kind: row.kind as ExpenseInput["kind"],
  amount: Number(row.amount),
  currency: row.currency as string,
  fx_rate: Number(row.fx_rate),
  notes: (row.notes as string | null) ?? null,
  payment_method: (row.payment_method as ExpenseInput["payment_method"]) ?? "card",
  wallet_id: (row.wallet_id as string | null) ?? null,
});

export function serverExecutor(db: ServerSupabase): Executor {
  const dayHref = async (dayId: string) => {
    const d = one(await db.from("itinerary_days").select("trip_country_id").eq("id", dayId).single());
    return `/itinerary?country=${d.trip_country_id}&day=${dayId}`;
  };

  return async (op: ExecOp) => {
    switch (op.fn) {
      case "addStop": {
        const { id } = ok(await addStop(op.dayId, op.stop as StopInput));
        return { inverse: [{ fn: "deleteStop", id }], created: [{ label: op.stop.title, href: await dayHref(op.dayId) }] };
      }
      case "updateStop": {
        const before = one(await db.from("itinerary_items").select("title, type, start_time, end_time, place_id, notes, day_id").eq("id", op.id).single());
        const prev: Partial<StopFields> = {};
        for (const k of STOP_KEYS) if (k in op.patch) (prev as Record<string, unknown>)[k] = k.endsWith("_time") ? (before[k] as string | null)?.slice(0, 5) ?? null : before[k];
        ok(await updateStop(op.id, op.patch as Partial<StopInput>));
        return { inverse: [{ fn: "updateStop", id: op.id, patch: prev }], created: [{ label: op.patch.title ?? before.title, href: await dayHref(before.day_id) }] };
      }
      case "moveStop": {
        const before = one(await db.from("itinerary_items").select("day_id, order_index, title").eq("id", op.id).single());
        let order = op.orderIndex;
        if (order === undefined) {
          const last = await db.from("itinerary_items").select("order_index").eq("day_id", op.dayId).order("order_index", { ascending: false }).limit(1);
          order = (last.data?.[0]?.order_index ?? -1) + 1;
        }
        ok(await reorderStops([{ id: op.id, day_id: op.dayId, order_index: order }]));
        return { inverse: [{ fn: "moveStop", id: op.id, dayId: before.day_id, orderIndex: before.order_index }], created: [{ label: before.title, href: await dayHref(op.dayId) }] };
      }
      case "deleteStop": {
        const b = one(await db.from("itinerary_items").select("day_id, title, type, start_time, end_time, place_id, notes").eq("id", op.id).single());
        ok(await deleteStop(op.id));
        const stop: StopFields = { title: b.title, type: b.type as StopFields["type"], start_time: b.start_time?.slice(0, 5) ?? null, end_time: b.end_time?.slice(0, 5) ?? null, place_id: b.place_id, notes: b.notes };
        return { inverse: [{ fn: "addStop", dayId: b.day_id, stop }] };
      }
      case "createPlace": {
        const { id } = ok(await createPlace(op.place as PlaceInput));
        return { inverse: [{ fn: "deletePlace", id }], created: [{ label: op.place.name, href: `/places?open=${id}` }] };
      }
      case "deletePlace":
        ok(await deletePlace(op.id));
        return { inverse: [] };
      case "createExpense": {
        const { id } = ok(await createExpense(op.expense as ExpenseInput));
        return { inverse: [{ fn: "deleteExpense", id }], created: [{ label: op.expense.title || op.expense.category, href: "/budget" }] };
      }
      case "updateExpenseAmount": {
        const row = one(await db.from("expenses").select("*").eq("id", op.id).single()) as Record<string, unknown>;
        ok(await updateExpense(op.id, { ...expenseInput(row), amount: op.amount }));
        return { inverse: [{ fn: "restoreExpense", id: op.id, row }], created: [{ label: (row.title as string) || (row.category as string), href: "/budget" }] };
      }
      case "restoreExpense":
        ok(await updateExpense(op.id, expenseInput(op.row)));
        return { inverse: [] };
      case "deleteExpense":
        ok(await deleteExpense(op.id));
        return { inverse: [] };
      case "addPacking": {
        const before = new Set((await db.from("packing_items").select("id").eq("trip_id", op.tripId)).data?.map((r) => r.id) ?? []);
        ok(await addPackingItems(op.tripId, op.items));
        const now = (await db.from("packing_items").select("id").eq("trip_id", op.tripId)).data ?? [];
        const ids = now.map((r) => r.id).filter((id) => !before.has(id));
        return { inverse: ids.length ? [{ fn: "deletePacking", ids }] : [], created: op.items.map((i) => ({ label: i.label, href: "/packing" })) };
      }
      case "deletePacking":
        for (const id of op.ids) ok(await deletePackingItem(id));
        return { inverse: [] };
      case "addPhrases": {
        // AI-proposed phrases are always saved as "AI · not verified".
        const { ids } = ok(await savePhrases(op.language, op.phrases.map((p) => ({ ...p, source: "ai" as const }))));
        return { inverse: ids.length ? [{ fn: "deletePhrases", ids }] : [], created: op.phrases.map((p) => ({ label: p.english, href: `/language/${op.language}` })) };
      }
      case "deletePhrases":
        ok(await deletePhrases(op.ids));
        return { inverse: [] };
    }
  };
}
