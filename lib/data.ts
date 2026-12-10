import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { countryFlag, countryName, getCountry } from "@/lib/countries";
import { autoGeoStatus, displayStatus } from "@/lib/status";
import { signPhotoPaths, withPhotoUrls } from "@/lib/storage";
import { getVaultState } from "@/lib/vault";
import { maskDocument } from "@/lib/vault-mask";
import { normalizeDocumentType } from "@/lib/types";
import { byNumber, byText, selectInBatches } from "@/lib/in-batches";
import type {
  Booking,
  City,
  DisplayStatus,
  DocumentRow,
  EntryRequirement,
  Expense,
  ItineraryDay,
  ItineraryItem,
  Memory,
  PackingItem,
  Photo,
  PhotoView,
  Place,
  Trip,
  TripCountry,
} from "@/lib/types";

export type CountryVM = TripCountry & {
  code: string;
  name: string;
  flag: string;
  region: string;
  display: DisplayStatus;
  cover_url: string | null;
  trip_title: string;
};
export type CityVM = City & { cover_url: string | null; country_code: string; country_name: string; flag: string; display: DisplayStatus };
export type PlaceVM = Place & { cover_url: string | null; city_name: string; country_code: string };
export type MemoryVM = Memory & { photos: PhotoView[] };

export type Graph = {
  trips: (Trip & { cover_url: string | null })[];
  countries: CountryVM[];
  cities: CityVM[];
  places: PlaceVM[];
  days: ItineraryDay[];
  items: ItineraryItem[];
  expenses: Expense[];
  memories: MemoryVM[];
  documents: DocumentRow[];
  bookings: Booking[];
  packing: PackingItem[];
  entries: EntryRequirement[];
  /** Receipts per expense id, with signed URLs. */
  receipts: Record<string, PhotoView[]>;
};

type Opts = {
  places?: boolean;
  days?: boolean;
  expenses?: boolean;
  memories?: boolean | { limit: number };
  /** Keep drafts in `memories`. Only the Memories page wants them; everything else sees published memories. */
  drafts?: boolean;
  documents?: boolean;
  /** Keep replaced (archived) document versions. Only the Documents page wants them. */
  archivedDocuments?: boolean;
  bookings?: boolean;
  packing?: boolean;
  entries?: boolean;
  receipts?: boolean;
  /** Which cover pictures get signed links. Pages with hundreds of stops ask for fewer. Default: all. */
  covers?: "all" | "countries" | "none";
};

async function safe<T>(p: PromiseLike<{ data: T | null; error: unknown }>, fallback: T): Promise<T> {
  try {
    const r = await p;
    return (r.data ?? fallback) as T;
  } catch {
    return fallback;
  }
}

/**
 * Load everything under the given trips (single user, small data → simple + fast).
 * A query waits only for the ids it filters by, so unrelated tables never hold each other up.
 */
export async function loadGraph(supabase: ServerSupabase, allTrips: Trip[], tripIds: string[], opts: Opts = {}): Promise<Graph> {
  const trips = allTrips.filter((t) => tripIds.includes(t.id));
  const tripTitle = new Map(trips.map((t) => [t.id, t.title]));
  const none = tripIds.length === 0;

  const tcsQuery = none ? Promise.resolve([] as TripCountry[]) : safe(supabase.from("trip_countries").select("*").in("trip_id", tripIds).order("order_index"), [] as TripCountry[]);
  const citiesQuery = tcsQuery.then((rows) => (rows.length ? safe(selectInBatches<City>(rows.map((t) => t.id), (ids) => supabase.from("cities").select("*").in("trip_country_id", ids).order("order_index"), byNumber((c) => c.order_index)), [] as City[]) : ([] as City[])));
  const daysQuery = tcsQuery.then((rows) => (opts.days && rows.length ? safe(selectInBatches<ItineraryDay>(rows.map((t) => t.id), (ids) => supabase.from("itinerary_days").select("*").in("trip_country_id", ids).order("day_number"), byNumber((d) => d.day_number)), [] as ItineraryDay[]) : ([] as ItineraryDay[])));
  const memoriesQuery =
    opts.memories && !none
      ? safe(
          (() => {
            const q = supabase.from("memories").select("*").in("trip_id", tripIds).order("date", { ascending: false }).order("created_at", { ascending: false });
            return typeof opts.memories === "object" ? q.limit(opts.memories.limit) : q;
          })(),
          [] as Memory[],
        ).then((rows) => (opts.drafts ? rows : rows.filter((m) => !(m as { is_draft?: boolean }).is_draft)))
      : Promise.resolve([] as Memory[]);

  const [tcs, cities, days, memories, places, items, ownMemPhotos, attachedPhotos, entries, expenses, documents, bookings, packing, allReceipts] = await Promise.all([
    tcsQuery,
    citiesQuery,
    daysQuery,
    memoriesQuery,
    citiesQuery.then((rows) => (opts.places && rows.length ? safe(selectInBatches<Place>(rows.map((c) => c.id), (ids) => supabase.from("places").select("*").in("city_id", ids).order("created_at"), byText((p) => p.created_at)), [] as Place[]) : ([] as Place[]))),
    daysQuery.then((rows) => (rows.length ? safe(selectInBatches<ItineraryItem>(rows.map((d) => d.id), (ids) => supabase.from("itinerary_items").select("*").in("day_id", ids).order("order_index"), byNumber((i) => i.order_index)), [] as ItineraryItem[]) : ([] as ItineraryItem[]))),
    memoriesQuery.then((rows) => (rows.length ? safe(supabase.from("photos").select("*").eq("entity_type", "memory").in("entity_id", rows.map((m) => m.id)).order("order_index"), [] as Photo[]) : ([] as Photo[]))),
    // Photos attached from a trip, city or place. Before 011_dashboard.sql the column is missing and this is empty.
    memoriesQuery.then((rows) => (rows.length ? safe(selectInBatches<Photo>(rows.map((m) => m.id), (ids) => supabase.from("photos").select("*").in("memory_id", ids).order("order_index"), byNumber((p) => p.order_index)), [] as Photo[]) : ([] as Photo[]))),
    tcsQuery.then((rows) => (opts.entries && rows.length ? safe(selectInBatches<EntryRequirement>(rows.map((t) => t.id), (ids) => supabase.from("entry_requirements").select("*").in("trip_country_id", ids)), [] as EntryRequirement[]) : ([] as EntryRequirement[]))),
    opts.expenses && !none ? safe(supabase.from("expenses").select("*").in("trip_id", tripIds).order("date", { ascending: false }), [] as Expense[]) : Promise.resolve([] as Expense[]),
    // Done here so every page gets it: a locked document's secrets never leave the server.
    opts.documents
      ? safe(supabase.from("documents").select("*").order("expiry_date", { ascending: true, nullsFirst: false }), [] as DocumentRow[]).then(async (rows) => {
          if (!rows.length) return rows;
          const vault = await getVaultState();
          return rows.filter((d) => opts.archivedDocuments || !d.archived_at).map((d) => maskDocument({ ...d, type: normalizeDocumentType(d.type) }, vault));
        })
      : Promise.resolve([] as DocumentRow[]),
    opts.bookings && !none ? safe(supabase.from("bookings").select("*").in("trip_id", tripIds).order("start_at"), [] as Booking[]) : Promise.resolve([] as Booking[]),
    opts.packing && !none ? safe(supabase.from("packing_items").select("*").in("trip_id", tripIds).order("order_index"), [] as PackingItem[]) : Promise.resolve([] as PackingItem[]),
    opts.receipts ? safe(supabase.from("photos").select("*").eq("entity_type", "expense").order("order_index"), [] as Photo[]) : Promise.resolve([] as Photo[]),
  ]);

  const memPhotos = [...ownMemPhotos, ...attachedPhotos.filter((p) => p.entity_type !== "memory")];

  // Filtered here rather than with a long `in` list: a single user's receipts are a short list anyway.
  const expenseIds = new Set(expenses.map((e) => e.id));
  const receiptPhotos = allReceipts.filter((p) => expenseIds.has(p.entity_id));

  // One batched signing call for every cover + memory photo + receipt.
  const covers = opts.covers ?? "all";
  const urls = await signPhotoPaths(supabase, [
    ...(covers === "none" ? [] : trips.map((t) => t.cover_path)),
    ...(covers === "none" ? [] : tcs.map((t) => t.cover_path)),
    ...(covers === "all" ? cities.map((c) => c.cover_path) : []),
    ...(covers === "all" ? places.map((p) => p.cover_path) : []),
    ...memPhotos.flatMap((p) => [p.path, p.thumb_path, p.medium_path ?? null]),
    ...receiptPhotos.flatMap((p) => [p.path, p.thumb_path]),
  ]);
  const u = (p: string | null) => (p ? (urls[p] ?? null) : null);

  const countries: CountryVM[] = tcs.map((t) => {
    const code = t.country_code.trim();
    return {
      ...t,
      status: autoGeoStatus(t.status, t.arrive_date, t.depart_date),
      code,
      name: countryName(code),
      flag: countryFlag(code),
      region: getCountry(code)?.region ?? "",
      display: displayStatus(autoGeoStatus(t.status, t.arrive_date, t.depart_date), t.arrive_date, t.depart_date),
      cover_url: u(t.cover_path),
      trip_title: tripTitle.get(t.trip_id) ?? "",
    };
  });
  const cMap = new Map(countries.map((c) => [c.id, c]));
  const cityVMs: CityVM[] = cities.map((c) => {
    const tc = cMap.get(c.trip_country_id);
    return {
      ...c,
      // A city's status follows its dates, like a country's. Only an undated city keeps what was chosen.
      status: autoGeoStatus(c.status, c.arrive_date, c.depart_date),
      cover_url: u(c.cover_path),
      country_code: tc?.code ?? "",
      country_name: tc?.name ?? "",
      flag: tc?.flag ?? "",
      display: displayStatus(autoGeoStatus(c.status, c.arrive_date, c.depart_date), c.arrive_date, c.depart_date),
    };
  });
  const cityMap = new Map(cityVMs.map((c) => [c.id, c]));
  const placeVMs: PlaceVM[] = places.map((p) => ({
    ...p,
    cover_url: u(p.cover_path),
    city_name: cityMap.get(p.city_id)?.name ?? "",
    country_code: cityMap.get(p.city_id)?.country_code ?? "",
  }));
  const photoViews: PhotoView[] = memPhotos.map((p) => ({ ...p, url: u(p.path), thumb_url: u(p.thumb_path) ?? u(p.path), medium_url: u(p.medium_path ?? null) }));
  const receipts: Record<string, PhotoView[]> = {};
  for (const p of receiptPhotos) (receipts[p.entity_id] ??= []).push({ ...p, url: u(p.path), thumb_url: u(p.thumb_path) ?? u(p.path) });
  const memoryVMs: MemoryVM[] = memories.map((m) => ({ ...m, photos: photoViews.filter((p) => p.memory_id === m.id || (p.entity_type === "memory" && p.entity_id === m.id)) }));

  return {
    trips: trips.map((t) => ({ ...t, cover_url: u(t.cover_path) })),
    countries,
    cities: cityVMs,
    places: placeVMs,
    days,
    items,
    expenses,
    memories: memoryVMs,
    documents,
    bookings,
    packing,
    entries,
    receipts,
  };
}

/** Photos attached to one entity, with signed URLs. */
export async function loadEntityPhotos(supabase: ServerSupabase, entityId: string) {
  const { data } = await supabase.from("photos").select("*").eq("entity_id", entityId).order("order_index");
  return withPhotoUrls(supabase, data ?? []);
}

/** Attribution text for a cover (shown for downloaded stock covers: Wikimedia, Unsplash, Foursquare). */
export async function coverAttribution(supabase: ServerSupabase, path: string | null) {
  if (!path) return null;
  const { data } = await supabase.from("photos").select("attribution, source").eq("path", path).maybeSingle();
  return data?.source === "wikimedia" ? data.attribution : null;
}
