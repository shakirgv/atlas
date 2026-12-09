import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { derivedStatus } from "@/lib/place-status";
import { must } from "@/actions/_util";

/**
 * Brings the status of these places in line with the itinerary: on a day means Planned, on none means Want to go,
 * Visited stays. Called after anything that adds, moves or removes a stop. The same rule runs in the database once
 * 020_place_planning.sql is in, so running it twice changes nothing.
 */
export async function syncPlaceStatuses(supabase: ServerSupabase, placeIds: (string | null | undefined)[]) {
  const ids = [...new Set(placeIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return;
  const [places, items] = await Promise.all([
    supabase.from("places").select("id, status").in("id", ids).then(must),
    supabase.from("itinerary_items").select("place_id").in("place_id", ids).then(must),
  ]);
  const scheduled = new Set(items.map((i) => i.place_id));
  for (const p of places) {
    const next = derivedStatus(p.status, scheduled.has(p.id));
    if (next !== p.status) must(await supabase.from("places").update({ status: next }).eq("id", p.id));
  }
}
