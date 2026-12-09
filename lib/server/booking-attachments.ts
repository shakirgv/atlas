import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";

/** Booking ids → their attached document ids. Empty before 022 runs (the old single link is used then). */
export async function bookingAttachments(supabase: ServerSupabase, bookingIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!bookingIds.length) return out;
  const res = await supabase.from("booking_documents").select("booking_id, document_id").in("booking_id", bookingIds);
  for (const l of res.data ?? []) out.set(l.booking_id, [...(out.get(l.booking_id) ?? []), l.document_id]);
  return out;
}
