import "server-only";
import { onThisDay, recapYears, type RecapInput, type RecapMemory, type RecapPhotoRow, type RecapPrep, type RecapYear } from "@/lib/recap";
import { readPrefs } from "@/lib/prefs";
import { byNumber, selectInBatches } from "@/lib/in-batches";
import { routesForTrips } from "@/lib/server/route-data";
import { buildStatsInput } from "@/lib/server/stats-input";
import { loadDishPhotos } from "@/lib/server/food";
import { getClimate } from "@/lib/server/weather";
import { signPhotoPaths, withPhotoUrls } from "@/lib/storage";
import type { Scope } from "@/lib/scope";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Photo, Trip } from "@/lib/types";

type RecapScope = Pick<Scope, "userId" | "email" | "settings" | "baseCurrency" | "trips">;

/** At most this many cities get a typical-climate lookup for "coldest day", and never for long. */
const CLIMATE_CITIES = 8;
const CLIMATE_TIMEOUT_MS = 4000;

const tminOf = (weather: unknown) => {
  const t = (weather as { tmin?: unknown } | null)?.tmin;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
};

/**
 * Everything a recap is computed from, for these trips. `scope.trips` must already leave sample trips out.
 * Photos are signed here; which of them count is decided in lib/recap.ts.
 */
export async function loadRecapInput(supabase: ServerSupabase, scope: RecapScope): Promise<RecapInput> {
  const { input: stats, g } = await buildStatsInput(supabase, scope, { memories: true, bookings: true, packing: true, entries: true });
  const prefs = readPrefs((scope.settings as { prefs?: unknown } | null)?.prefs).recap;
  const placeIds = g.places.map((p) => p.id);
  const coverPaths = g.trips.flatMap((t) => (t.cover_path ? [t.cover_path] : []));

  const triedDishes = (stats.food ?? []).filter((d) => d.status === "tried").map((d) => d.id);
  const [placePhotos, ownCovers, dishPhotos] = await Promise.all([
    // Place photos I added. Downloaded covers have another source or a provider credit.
    placeIds.length
      ? selectInBatches<Photo>(placeIds, (ids) => supabase.from("photos").select("*").eq("entity_type", "place").eq("source", "upload").in("entity_id", ids), byNumber((p) => p.order_index)).then((r) => (r.data ?? []).filter((p) => !p.attribution))
      : Promise.resolve([] as Photo[]),
    coverPaths.length ? supabase.from("photos").select("path, source, attribution").in("path", coverPaths) : Promise.resolve({ data: [] as { path: string; source: string; attribution: string | null }[] }),
    // Photos of tried dishes: only my own uploads, never a downloaded picture.
    loadDishPhotos(supabase, triedDishes).catch(() => ({}) as Awaited<ReturnType<typeof loadDishPhotos>>),
  ]);
  const signedPlaces = await withPhotoUrls(supabase, placePhotos);
  const mediumUrls = await signPhotoPaths(supabase, placePhotos.map((p) => p.medium_path ?? null));
  const mine = new Set((ownCovers.data ?? []).filter((p) => p.source === "upload" && !p.attribution).map((p) => p.path));

  const memories: RecapMemory[] = g.memories.map((m) => {
    const x = m;
    return {
      id: m.id,
      tripId: m.trip_id,
      cityId: m.city_id,
      date: m.date,
      title: m.title,
      body: m.body,
      mood: m.mood,
      favorite: Boolean(x.favorite),
      isPrivate: Boolean(x.is_private),
      excluded: Boolean(x.exclude_from_recap),
      coverPhotoId: x.cover_photo_id ?? null,
      tmin: tminOf(x.weather),
    };
  });

  const photos: RecapPhotoRow[] = [
    ...g.memories.flatMap((m) =>
      m.photos.map((p) => ({
        id: p.id,
        url: p.medium_url ?? p.url,
        thumbUrl: p.thumb_url,
        caption: p.caption,
        memoryId: m.id,
        placeId: null,
        takenAt: p.taken_at,
        useOwnDate: Boolean((p as { use_own_date?: boolean }).use_own_date),
        source: p.source,
        attribution: p.attribution,
        order: p.order_index,
      })),
    ),
    ...signedPlaces.map((p) => ({
      id: p.id,
      url: (p.medium_path && mediumUrls[p.medium_path]) || p.url,
      thumbUrl: p.thumb_url,
      caption: p.caption,
      memoryId: null,
      placeId: p.entity_id,
      takenAt: p.taken_at,
      useOwnDate: Boolean((p as { use_own_date?: boolean }).use_own_date),
      source: p.source,
      attribution: p.attribution,
      order: p.order_index,
    })),
  ];

  const tripOfStay = new Map(g.countries.map((c) => [c.id, c.trip_id]));
  const prep: RecapPrep[] = g.trips.map((t) => {
    const packing = g.packing.filter((p) => p.trip_id === t.id && !(p as { leave_behind?: boolean }).leave_behind);
    const entries = g.entries.filter((e) => tripOfStay.get(e.trip_country_id) === t.id);
    return {
      tripId: t.id,
      bookings: g.bookings.filter((b) => b.trip_id === t.id && b.status !== "cancelled").length,
      packed: packing.filter((p) => p.packed).length,
      packing: packing.length,
      docsReady: entries.filter((e) => e.status === "approved" || e.status === "not_needed").length,
      docs: entries.length,
    };
  });

  // "Coldest day" falls back to typical weather only where no memory measured it.
  const measured = new Set(memories.filter((m) => m.tmin != null && m.cityId).map((m) => m.cityId));
  const doneCities = g.cities.filter((c) => c.lat != null && c.lng != null && c.arrive_date && c.arrive_date <= stats.today && !measured.has(c.id)).slice(-CLIMATE_CITIES);
  const climate: Record<string, number[]> = {};
  await Promise.race([
    Promise.all(
      doneCities.map(async (c) => {
        const months = await getClimate(c.lat!, c.lng!);
        if (months?.length === 12) climate[c.id] = months.map((m) => m.tmin);
      }),
    ),
    new Promise((r) => setTimeout(r, CLIMATE_TIMEOUT_MS)),
  ]);

  const { stops } = routesForTrips(g.trips.map((t) => t.id), g.countries, g.cities, scope.settings);
  const cityModes: Record<string, string | null> = {};
  for (const s of stops) if (s.kind === "city") cityModes[s.id] = s.transport ?? null;

  return {
    stats,
    trips: g.trips.map((t) => ({ id: t.id, createdAt: t.created_at, coverUrl: t.cover_path && mine.has(t.cover_path) ? t.cover_url : null })),
    places: g.places.map((p) => ({ id: p.id, status: p.status, rating: p.rating, mustSee: Boolean((p as { must_see?: boolean }).must_see) })),
    memories,
    photos,
    prep,
    climate,
    cityModes,
    expenseCities: Object.fromEntries(g.expenses.map((e) => [e.id, e.city_id])),
    dishPhotos: Object.values(dishPhotos)
      .flat()
      .filter((p) => p.source === "upload" && !p.attribution)
      .map((p) => ({ id: p.id, dishId: p.entity_id, url: p.url, thumbUrl: p.thumb_url })),
    prefs,
  };
}

/**
 * The years with a recap, from trip dates alone (no photos, no memories), for the dashboard and Settings.
 * `trips` must already leave sample trips out and carry their effective status.
 */
export async function loadRecapYears(supabase: ServerSupabase, trips: Trip[], today: string): Promise<RecapYear[]> {
  const ids = trips.map((t) => t.id);
  if (!ids.length) return [];
  const { data: stays } = await selectInBatches<{ id: string; trip_id: string; country_code: string; arrive_date: string | null; depart_date: string | null }>(ids, (chunk) =>
    supabase.from("trip_countries").select("id, trip_id, country_code, arrive_date, depart_date").in("trip_id", chunk),
  );
  return recapYears({
    stats: {
      today,
      currency: "",
      home: { name: "", lat: 0, lng: 0 },
      trips: trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start: t.start_date, end: t.end_date, travellers: t.travellers ?? null })),
      stays: (stays ?? []).map((s) => ({ id: s.id, tripId: s.trip_id, code: s.country_code.trim(), arrive: s.arrive_date, depart: s.depart_date })),
      cities: [],
      places: [],
      expenses: [],
      legs: [],
    },
    trips: trips.map((t) => ({ id: t.id, createdAt: t.created_at, coverUrl: null })),
    places: [],
    memories: [],
    photos: [],
    prep: [],
    climate: {},
    cityModes: {},
    expenseCities: {},
    prefs: readPrefs(null).recap,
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
