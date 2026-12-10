import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { countryFlag, countryName } from "@/lib/countries";
import { entryOverview, type EntryRow } from "@/lib/entry";
import { byText, selectInBatches } from "@/lib/in-batches";
import { isDreamTrip } from "@/lib/map-status";
import type { EntryRequirement, Trip } from "@/lib/types";

type TcLite = { id: string; trip_id: string; country_code: string; order_index: number | null; arrive_date: string | null; depart_date: string | null };

/**
 * Visas & entry rows for every trip, from two light queries (countries and their requirements), so the
 * table's trip filter can switch trips in the browser without loading each trip's whole graph.
 */
export async function loadEntryRows(supabase: ServerSupabase, trips: Trip[], ctx: { today: string; passportExpiry: string | null; passportCountry: string | null }): Promise<EntryRow[]> {
  if (!trips.length) return [];
  const tripIds = trips.map((t) => t.id);
  const titles = new Map(trips.map((t) => [t.id, t.title]));
  const tcRes = await selectInBatches<TcLite>(tripIds, (ids) => supabase.from("trip_countries").select("id, trip_id, country_code, order_index, arrive_date, depart_date").in("trip_id", ids), byText((r) => r.id));
  if (tcRes.error) throw new Error(tcRes.error.message);
  const tcs = tcRes.data ?? [];
  // A failed read of the requirements shows every country as not checked rather than breaking the page.
  const entries = tcs.length ? ((await selectInBatches<EntryRequirement>(tcs.map((t) => t.id), (ids) => supabase.from("entry_requirements").select("*").in("trip_country_id", ids), byText((r) => r.id))).data ?? []) : [];
  const countries = tcs.map((c) => {
    const code = c.country_code.trim();
    return { ...c, code, name: countryName(code), flag: countryFlag(code), trip_title: titles.get(c.trip_id) ?? "" };
  });
  return entryOverview(countries, entries, { ...ctx, dreamTripIds: new Set(trips.filter(isDreamTrip).map((t) => t.id)) });
}
