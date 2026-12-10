import "server-only";
import { CAPITALS } from "@/lib/collection-data";
import type { BuiltinCollection, CollectionVisit, StoredItem } from "@/lib/collections";
import type { ServerSupabase } from "@/lib/supabase/server";

type Supa = Pick<ServerSupabase, "from">;

const missing = (e: { code?: string } | null | undefined) => ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"].includes(e?.code ?? "");

/** collection_items as stored; `builtin` or `collection_id` says whose item it is. */
export type CollectionItemRow = StoredItem & {
  id: string;
  builtin: BuiltinCollection | null;
  collection_id: string | null;
  name: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  order_index: number;
  updated_at: string;
};

export type CustomCollectionRow = { id: string; name: string; icon: string | null; description: string | null; order_index: number; created_at: string };

/** Every stored item, or `missing` before 033_collections.sql. */
export async function loadCollectionRows(supabase: Supa): Promise<{ missing: boolean; items: CollectionItemRow[]; collections: CustomCollectionRow[] }> {
  const [items, cols] = await Promise.all([supabase.from("collection_items").select("*").order("order_index"), supabase.from("collections").select("*").order("order_index").order("created_at")]);
  if (items.error || cols.error) {
    if (missing(items.error) || missing(cols.error)) return { missing: true, items: [], collections: [] };
    throw new Error((items.error ?? cols.error)!.message);
  }
  return { missing: false, items: items.data as unknown as CollectionItemRow[], collections: cols.data as unknown as CustomCollectionRow[] };
}

/** Built-in items I marked Visited, for the badges. Empty before 033_collections.sql. */
export function collectionVisits(rows: readonly CollectionItemRow[]): CollectionVisit[] {
  const capitalCountry = new Map(CAPITALS.map((c) => [c.key, c.countries[0] ?? null]));
  return rows
    .filter((r) => r.builtin && r.status === "visited")
    .map((r) => ({ collection: r.builtin!, key: r.item_key, country: r.builtin === "capitals" ? (capitalCountry.get(r.item_key) ?? null) : null, date: r.visited_on ?? r.updated_at.slice(0, 10) }));
}
