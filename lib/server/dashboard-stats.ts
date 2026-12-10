import "server-only";
import { inMemory, photoTrips, type StatRows } from "@/lib/dashboard-stats";
import { myPhotos } from "@/lib/server/trip-photos";
import { signPhotoPaths } from "@/lib/storage";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Photo, Trip } from "@/lib/types";
import type { PhotoStrip } from "@/components/dashboard/recent-memories";

const PAGE = 1000;

type Query<T> = { range(from: number, to: number): PromiseLike<{ data: T[] | null; error: unknown }> };

async function all<T>(query: () => Query<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await query().range(from, from + PAGE - 1);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Just enough of every trip to add up the stat cards, whichever trip is active. */
export async function loadStatRows(supabase: ServerSupabase, trips: Trip[]) {
  const [countries, cities, places, memories, expenses, photos] = await Promise.all([
    all<StatRows["countries"][number]>(() => supabase.from("trip_countries").select("id, trip_id, country_code, status, arrive_date, depart_date, budget").order("id")),
    all<StatRows["cities"][number]>(() => supabase.from("cities").select("id, trip_country_id").order("id")),
    all<StatRows["places"][number]>(() => supabase.from("places").select("id, city_id, status").order("id")),
    all<StatRows["memories"][number] & { is_draft?: boolean }>(() => supabase.from("memories").select("*").order("id")).then((rows) => rows.filter((m) => !m.is_draft)),
    all<StatRows["expenses"][number]>(() => supabase.from("expenses").select("trip_id, kind, amount_base").order("id")),
    myPhotos(supabase).catch(() => [] as Photo[]),
  ]);
  const rows: StatRows = { trips, countries, cities, places, memories, expenses, photos };
  return { rows, photos };
}

/** The six newest photos of whichever of these trips has the newest one. */
export async function loadPhotoStrip(supabase: ServerSupabase, rows: StatRows, photos: Photo[], tripIds: string[]): Promise<PhotoStrip | null> {
  const tripOf = photoTrips(rows);
  const wanted = new Set(tripIds);
  // Already newest first.
  const free = photos.filter((p) => !inMemory(p) && wanted.has(tripOf.get(p.id) ?? ""));
  if (!free.length) return null;
  const tripId = tripOf.get(free[0]!.id)!;
  const strip = free.filter((p) => tripOf.get(p.id) === tripId).slice(0, 6);
  const urls = await signPhotoPaths(supabase, strip.map((p) => p.thumb_path ?? p.path));
  return {
    tripId,
    date: (strip[0]!.taken_at ?? strip[0]!.created_at).slice(0, 10),
    photos: strip.map((p) => ({ id: p.id, thumbUrl: urls[p.thumb_path ?? p.path] ?? null, caption: p.caption })),
  };
}
