import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";

const MISSING = ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"];
export const isMissing = (error: { code?: string } | null | undefined) => MISSING.includes(error?.code ?? "");

/** A new packing row with the fields 023_packing.sql adds. */
export type NewPackingRow = {
  trip_id: string;
  label: string;
  category: string;
  order_index: number;
  packed?: boolean;
  quantity?: number;
  note?: string | null;
  to_buy?: boolean;
  bag_id?: string | null;
  weight_g?: number | null;
  booking_id?: string | null;
  document_id?: string | null;
  leave_behind?: boolean;
};

/** Before 023 runs only these exist, and a quantity is written into the name: "Socks ×7". */
const legacy = (r: NewPackingRow) => ({
  trip_id: r.trip_id,
  label: (r.quantity ?? 1) > 1 ? `${r.label} ×${r.quantity}` : r.label,
  category: r.category,
  order_index: r.order_index,
  packed: r.packed ?? false,
});

/**
 * Inserts rows with every field, or, before 023 runs, with the core ones. `full` says which happened,
 * so the caller can say what wasn't saved.
 */
export async function insertPackingRows(supabase: ServerSupabase, rows: NewPackingRow[]): Promise<{ full: boolean }> {
  if (!rows.length) return { full: true };
  const res = await supabase.from("packing_items").insert(rows);
  if (!res.error) return { full: true };
  if (!isMissing(res.error)) throw new Error(res.error.message);
  const again = await supabase.from("packing_items").insert(rows.map(legacy));
  if (again.error) throw new Error(again.error.message);
  return { full: false };
}
