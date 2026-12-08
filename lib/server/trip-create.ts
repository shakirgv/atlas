import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { byNumber, byText, selectInBatches } from "@/lib/in-batches";
import type { CopySource, TripPlan } from "@/lib/trip-plan";
import type { City, Expense, ItineraryDay, ItineraryItem, Photo, Place, Trip, TripCountry } from "@/lib/types";

const need = <T>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

/** Everything of one trip that a copy takes. A failed read stops the copy: half a trip must not look whole. */
export async function loadCopySource(supabase: ServerSupabase, tripId: string): Promise<CopySource> {
  const trip = need<Trip>(await supabase.from("trips").select("*").eq("id", tripId).single());
  const countries = need<TripCountry[]>(await supabase.from("trip_countries").select("*").eq("trip_id", tripId).order("order_index"));
  const countryIds = countries.map((c) => c.id);
  const [cities, days, expenses] = await Promise.all([
    selectInBatches<City>(countryIds, (ids) => supabase.from("cities").select("*").in("trip_country_id", ids).order("order_index"), byNumber((c) => c.order_index)).then(need),
    selectInBatches<ItineraryDay>(countryIds, (ids) => supabase.from("itinerary_days").select("*").in("trip_country_id", ids).order("day_number"), byNumber((d) => d.day_number)).then(need),
    selectInBatches<Expense>([tripId], (ids) => supabase.from("expenses").select("*").in("trip_id", ids).eq("kind", "planned").order("date"), byText((e) => e.date)).then(need),
  ]);
  const [places, items] = await Promise.all([
    selectInBatches<Place>(cities!.map((c) => c.id), (ids) => supabase.from("places").select("*").in("city_id", ids).order("created_at"), byText((p) => p.created_at)).then(need),
    selectInBatches<ItineraryItem>(days!.map((d) => d.id), (ids) => supabase.from("itinerary_items").select("*").in("day_id", ids).order("order_index"), byNumber((i) => i.order_index)).then(need),
  ]);
  const paths = [trip, ...countries, ...cities!, ...places!].flatMap((r) => (r.cover_path ? [r.cover_path] : []));
  const unique = [...new Set(paths)];
  const covers: Photo[] = [];
  // Paths are long, so fewer fit in one request than ids.
  for (let i = 0; i < unique.length; i += 40) covers.push(...need<Photo[]>(await supabase.from("photos").select("*").in("path", unique.slice(i, i + 40))));
  return { trip, countries, cities: cities!, places: places!, days: days!, items: items!, expenses: expenses!, covers };
}

const TABLES = [
  ["countries", "trip_countries"],
  ["cities", "cities"],
  ["places", "places"],
  ["days", "itinerary_days"],
  ["items", "itinerary_items"],
  ["expenses", "expenses"],
  ["covers", "photos"],
] as const;

/** Gives the new trip the source's own cover, with its own photo row so the credit comes along. */
export function copiedCover(source: CopySource, tripId: string, plan: TripPlan): string | null {
  const photo = source.covers.find((p) => p.path === source.trip.cover_path);
  if (!photo) return null;
  const { path, thumb_path, width, height, source: from, attribution } = photo;
  plan.covers.push({ entity_type: "trip", entity_id: tripId, path, thumb_path, width, height, source: from, attribution, order_index: 0 });
  return path;
}

/** Inserts the rows of a planned trip, parents first. */
export async function insertPlan(supabase: ServerSupabase, plan: TripPlan) {
  for (const [key, table] of TABLES) {
    const rows = plan[key];
    for (let i = 0; i < rows.length; i += 500) need(await supabase.from(table).insert(rows.slice(i, i + 500) as never));
  }
}

/** Undoes a half-made trip. Its children go with it; the cover rows have no foreign key, so they go by id. */
export async function discardTrip(supabase: ServerSupabase, tripId: string, plan: TripPlan) {
  const entities = [...new Set([tripId, ...plan.covers.map((p) => String(p.entity_id))])];
  for (let i = 0; i < entities.length; i += 200) await supabase.from("photos").delete().in("entity_id", entities.slice(i, i + 200));
  await supabase.from("trips").delete().eq("id", tripId);
}
