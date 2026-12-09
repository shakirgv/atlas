import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { loadGraph } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { signPhotoPaths } from "@/lib/storage";
import { listItems } from "@/lib/trip-list";
import { homeOf } from "@/lib/trip-route";
import type { Settings, Trip } from "@/lib/types";

/** The cards of the Trips page. Only the one picture each card shows is signed. */
export async function loadTripList(supabase: ServerSupabase, trips: Trip[], settings: Settings | null) {
  const graph = await loadGraph(supabase, trips, trips.map((t) => t.id), { days: true, expenses: true, documents: true, bookings: true, packing: true, entries: true, covers: "none" });
  const { items, coverPaths } = listItems({ ...graph, slotData: { documents: graph.documents, bookings: graph.bookings, entries: graph.entries } }, todayIso(), homeOf(settings));
  const urls = await signPhotoPaths(supabase, [...coverPaths.values()]);
  return items.map((t) => ({ ...t, coverUrl: urls[coverPaths.get(t.id) ?? ""] ?? null }));
}
