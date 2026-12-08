import "server-only";
import { selectInBatches } from "@/lib/in-batches";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Photo } from "@/lib/types";

const PAGE = 1000;

/** Every photo I uploaded (receipts aside), newest first. Paged past Supabase's 1000-row cap. */
export async function myPhotos(supabase: ServerSupabase): Promise<Photo[]> {
  const rows: Photo[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("photos").select("*").eq("source", "upload").neq("entity_type", "expense").order("created_at", { ascending: false }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * The photos on one trip's own pages (trip, countries, cities, places), which a memory can borrow.
 * `canAttach` is false until 011_dashboard.sql adds the link column.
 */
export async function tripPhotoRows(supabase: ServerSupabase, tripId: string) {
  const [{ data: countries }, probe, photos] = await Promise.all([
    supabase.from("trip_countries").select("id").eq("trip_id", tripId),
    supabase.from("photos").select("memory_id").limit(1),
    myPhotos(supabase),
  ]);
  const countryIds = (countries ?? []).map((c) => c.id);
  const cities = countryIds.length ? ((await selectInBatches<{ id: string }>(countryIds, (ids) => supabase.from("cities").select("id").in("trip_country_id", ids))).data ?? []) : [];
  const cityIds = cities.map((c) => c.id);
  const places = cityIds.length ? ((await selectInBatches<{ id: string }>(cityIds, (ids) => supabase.from("places").select("id").in("city_id", ids))).data ?? []) : [];
  const entities = new Set([tripId, ...countryIds, ...cityIds, ...places.map((p) => p.id)]);
  return { rows: photos.filter((p) => p.entity_type !== "memory" && entities.has(p.entity_id)), canAttach: !probe.error };
}
