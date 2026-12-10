import "server-only";
import type { Graph } from "@/lib/data";
import { onThisDay, recapYears, type RecapInput, type RecapPhoto } from "@/lib/recap";
import { routesForTrips } from "@/lib/server/route-data";
import { signPhotoPaths, withPhotoUrls } from "@/lib/storage";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Photo, Settings } from "@/lib/types";

/** Everything a recap reads. `g` must hold every trip, with places, expenses and memories. */
export async function loadRecapInput(supabase: ServerSupabase, settings: Settings | null, g: Graph, today: string): Promise<RecapInput> {
  const { stops } = routesForTrips(g.trips.map((t) => t.id), g.countries, g.cities, settings);
  // Downloaded Wikimedia covers aren't my photos, so they never count here.
  const { data } = await supabase.from("photos").select("*").eq("source", "upload").in("entity_type", ["trip", "country", "city", "place"]);
  const inScope = new Set([...g.trips.map((t) => t.id), ...g.countries.map((c) => c.id), ...g.cities.map((c) => c.id), ...g.places.map((p) => p.id)]);
  const covers = new Set([...g.cities.map((c) => c.cover_path), ...g.places.map((p) => p.cover_path)]);
  const own = await withPhotoUrls(supabase, ((data ?? []) as Photo[]).filter((p) => inScope.has(p.entity_id)));

  // A photo attached to a memory is already in that memory's list.
  const inMemory = new Set(g.memories.flatMap((m) => m.photos.map((x) => x.id)));
  const photos: RecapPhoto[] = [
    ...g.memories.flatMap((m) =>
      m.photos.filter((p) => p.source === "upload").map((p): RecapPhoto => ({ id: p.id, url: p.url, thumbUrl: p.thumb_url, date: p.taken_at?.slice(0, 10) ?? m.date, caption: p.caption, linked: "memory" })),
    ),
    ...own.filter((p) => !inMemory.has(p.id)).map((p): RecapPhoto => ({ id: p.id, url: p.url, thumbUrl: p.thumb_url, date: (p.taken_at ?? p.created_at).slice(0, 10), caption: p.caption, linked: covers.has(p.path) ? "cover" : "other" })),
  ];

  return {
    today,
    stays: g.countries.map((c) => ({ id: c.id, code: c.code, name: c.name, flag: c.flag, status: c.status, arrive: c.arrive_date, depart: c.depart_date })),
    stops: stops.map((s) => ({ key: s.key, kind: s.kind, id: s.id, tripCountryId: s.tripCountryId, name: s.name, lat: s.lat, lng: s.lng, arrive: s.arrive, mode: s.transport })),
    places: g.places.map((p) => ({ id: p.id, name: p.name, cityId: p.city_id, status: p.status, rating: p.rating })),
    expenses: g.expenses.map((e) => ({ date: e.date, kind: e.kind, category: e.category, amount_base: e.amount_base })),
    memories: g.memories.map((m) => ({ id: m.id, date: m.date, title: m.title, body: m.body })),
    photos,
  };
}

/** The years with a trip that has begun, for the dashboard's recap link. */
export async function loadRecapYears(supabase: ServerSupabase, today: string) {
  const { data: stays } = await supabase.from("trip_countries").select("id, status, arrive_date, depart_date, country_code");
  return recapYears({
    today,
    stays: (stays ?? []).map((s) => ({ id: s.id, code: s.country_code, name: "", flag: "", status: s.status, arrive: s.arrive_date, depart: s.depart_date })),
    stops: [],
    places: [],
    expenses: [],
    memories: [],
    photos: [],
  });
}

/** Past years across every trip, not only the active one: last year's Rome is a different trip. */
export async function loadOnThisDay(supabase: ServerSupabase, today: string) {
  const [{ data: memories }, { data: photos }, { data: cities }, { data: places }] = await Promise.all([
    // "*" so the cover (migration 025) is used once it exists.
    supabase.from("memories").select("*").then((r) => ({ ...r, data: (r.data ?? []).filter((m) => !m.is_draft) })),
    supabase.from("photos").select("*").eq("source", "upload").neq("entity_type", "expense").order("order_index"),
    supabase.from("cities").select("id, name"),
    supabase.from("places").select("id, name, city_id"),
  ]);
  const cityName = new Map((cities ?? []).map((c) => [c.id, c.name]));
  const placeRow = new Map((places ?? []).map((p) => [p.id, p]));
  const list = photos ?? [];
  const firstPhoto = new Map<string, (typeof list)[number]>();
  const memoryOf = (p: (typeof list)[number]) => p.memory_id ?? (p.entity_type === "memory" ? p.entity_id : null);
  const covers = new Map((memories ?? []).flatMap((m) => (m.cover_photo_id ? [[m.cover_photo_id, m.id] as const] : [])));
  for (const p of list) {
    const id = memoryOf(p);
    if (id && (!firstPhoto.has(id) || covers.get(p.id) === id)) firstPhoto.set(id, p);
  }
  const picture = (p: (typeof list)[number] | undefined) => (p ? (p.medium_path ?? p.thumb_path ?? p.path) : null);
  const placeOf = (entityType: string, entityId: string) => {
    if (entityType === "city") return cityName.get(entityId) ?? null;
    if (entityType === "place") {
      const place = placeRow.get(entityId);
      return place ? (cityName.get(place.city_id) ?? place.name) : null;
    }
    const memory = entityType === "memory" ? (memories ?? []).find((m) => m.id === entityId) : null;
    return memory?.city_id ? (cityName.get(memory.city_id) ?? null) : null;
  };

  // Match first and sign afterwards, so only what is shown gets a link.
  const matched = onThisDay(
    (memories ?? []).map((m) => ({ id: m.id, date: m.date, title: m.title, body: m.body, place: m.city_id ? (cityName.get(m.city_id) ?? null) : null, thumbUrl: picture(firstPhoto.get(m.id)) })),
    list.flatMap((p) => (p.taken_at ? [{ id: p.id, date: p.taken_at.slice(0, 10), caption: p.caption, place: placeOf(p.entity_type, p.entity_id), thumbUrl: p.thumb_path ?? p.path, url: p.path, memoryId: memoryOf(p) }] : [])),
    today,
    6,
  );
  const urls = await signPhotoPaths(supabase, matched.flatMap((i) => [i.thumbUrl, i.kind === "photo" ? i.url : null]));
  return matched.map((i) => ({ ...i, thumbUrl: i.thumbUrl ? (urls[i.thumbUrl] ?? null) : null, ...(i.kind === "photo" ? { url: i.url ? (urls[i.url] ?? null) : null } : {}) }));
}
