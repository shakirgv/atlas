import "server-only";
import { statsDishesOf, type DishRow, type DishView, type StatsDish } from "@/lib/food";
import { selectInBatches } from "@/lib/in-batches";
import { withPhotoUrls } from "@/lib/storage";
import type { Photo, PhotoView } from "@/lib/types";
import type { ServerSupabase } from "@/lib/supabase/server";

const missing = (e: { code?: string } | null | undefined) => ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"].includes(e?.code ?? "");

/** Every dish, or `missing` before 034_food.sql. */
export async function loadDishRows(supabase: Pick<ServerSupabase, "from">): Promise<{ missing: boolean; rows: DishRow[] }> {
  const res = await supabase.from("dishes").select("*").order("created_at");
  if (res.error) {
    if (missing(res.error)) return { missing: true, rows: [] };
    throw new Error(res.error.message);
  }
  return { missing: false, rows: (res.data ?? []).map((r) => ({ ...r, flags: r.flags ?? [], price: r.price == null ? null : Number(r.price) })) as unknown as DishRow[] };
}

/** For Stats, badges and the recap. */
export function statsDishes(rows: readonly DishRow[]): StatsDish[] {
  return statsDishesOf(rows);
}

/** Each dish's photos, in my order, with signed links. */
export async function loadDishPhotos(supabase: ServerSupabase, ids: readonly string[]): Promise<Record<string, PhotoView[]>> {
  if (!ids.length) return {};
  const res = await selectInBatches<Photo>(ids, (b) => supabase.from("photos").select("*").eq("entity_type", "dish").in("entity_id", b), (a, b) => a.order_index - b.order_index);
  const signed = await withPhotoUrls(supabase, res.data ?? []);
  const out: Record<string, PhotoView[]> = {};
  for (const p of signed) (out[p.entity_id] ??= []).push(p);
  return out;
}

/** Rows to screen views: the city and place names, the first photo and how many there are. */
export async function dishViews(supabase: ServerSupabase, rows: readonly DishRow[], opts: { photos?: boolean } = {}): Promise<{ dishes: DishView[]; photos: Record<string, PhotoView[]> }> {
  const cityIds = [...new Set(rows.flatMap((d) => (d.city_id ? [d.city_id] : [])))];
  const placeIds = [...new Set(rows.flatMap((d) => (d.place_id ? [d.place_id] : [])))];
  const [cities, places, photos] = await Promise.all([
    cityIds.length ? selectInBatches<{ id: string; name: string }>(cityIds, (b) => supabase.from("cities").select("id, name").in("id", b)) : Promise.resolve({ data: [] }),
    placeIds.length ? selectInBatches<{ id: string; name: string }>(placeIds, (b) => supabase.from("places").select("id, name").in("id", b)) : Promise.resolve({ data: [] }),
    opts.photos === false ? Promise.resolve({} as Record<string, PhotoView[]>) : loadDishPhotos(supabase, rows.map((d) => d.id)),
  ]);
  const cityName = new Map((cities.data ?? []).map((c) => [c.id, c.name]));
  const placeName = new Map((places.data ?? []).map((p) => [p.id, p.name]));
  const dishes = rows.map((d) => {
    const own = photos[d.id] ?? [];
    const first = own[0];
    return {
      ...d,
      cityLabel: (d.city_id && cityName.get(d.city_id)) || d.city_name || null,
      placeName: (d.place_id && placeName.get(d.place_id)) || null,
      photo: first ? { id: first.id, thumbUrl: first.thumb_url, url: first.url } : null,
      photoCount: own.length,
    };
  });
  return { dishes, photos };
}

/** The dishes of one country, for its page's Must-try card, with their photos for the edit dialog. */
export async function loadCountryDishes(supabase: ServerSupabase, countryCode: string): Promise<{ missing: boolean; dishes: DishView[]; photos: Record<string, PhotoView[]> }> {
  const res = await supabase.from("dishes").select("*").eq("country_code", countryCode.toUpperCase()).order("created_at");
  if (res.error) {
    if (missing(res.error)) return { missing: true, dishes: [], photos: {} };
    throw new Error(res.error.message);
  }
  const rows = (res.data ?? []).map((r) => ({ ...r, flags: r.flags ?? [], price: r.price == null ? null : Number(r.price) })) as unknown as DishRow[];
  return { missing: false, ...(await dishViews(supabase, rows)) };
}
