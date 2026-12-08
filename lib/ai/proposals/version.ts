import { createHash } from "node:crypto";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { VersionKeys } from "./types";

/** Stable hash of rows: sorted by id, keys in a fixed order. */
export function hashRows(groups: Record<string, Record<string, unknown>[]>) {
  const norm = Object.keys(groups)
    .sort()
    .map((k) => [k, [...groups[k]!].sort((a, b) => String(a.id ?? a.label).localeCompare(String(b.id ?? b.label))).map((r) => Object.keys(r).sort().map((f) => [f, r[f] ?? null]))]);
  return createHash("sha256").update(JSON.stringify(norm)).digest("hex").slice(0, 32);
}

function rows<T>(r: { data: T[] | null; error: { message: string } | null }): T[] {
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
}

/** The version of the data a proposal depends on. Any change to those rows changes it. */
export async function computeVersion(db: ServerSupabase, keys: VersionKeys): Promise<string> {
  const groups: Record<string, Record<string, unknown>[]> = {};
  if (keys.days?.length) {
    groups.days = rows(await db.from("itinerary_days").select("id, date, city_id, day_number").in("id", keys.days));
    groups.items = rows(await db.from("itinerary_items").select("id, day_id, title, type, start_time, end_time, place_id, order_index, notes").in("day_id", keys.days));
  }
  if (keys.cities?.length) groups.places = rows(await db.from("places").select("id, name, city_id").in("city_id", keys.cities));
  if (keys.expenses?.length) groups.expenses = rows(await db.from("expenses").select("id, amount, currency, kind, title").in("id", keys.expenses));
  if (keys.packingTrip) groups.packing = rows(await db.from("packing_items").select("id, label, category").eq("trip_id", keys.packingTrip));
  if (keys.phrasesLanguage) groups.phrases = rows(await db.from("phrases").select("id, english, local_text").eq("language", keys.phrasesLanguage));
  return hashRows(groups);
}
