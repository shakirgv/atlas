import "server-only";
import { compareText } from "@/lib/format";
import unescoRows from "@/data/unesco-sites.json";
import { CAPITALS, COLLECTIONS_SNAPSHOT } from "@/lib/collection-data";
import type { CustomCollectionRow } from "@/lib/server/collection-rows";
import { itemsNear, itemStates, suggestionsOf, unescoItems, WONDERS, type BuiltinCollection, type BuiltinItem, type Evidence, type ItemState, type ItemStatus, type StoredItem, type Suggestion, type UnescoRow } from "@/lib/collections";
import { buildModel, computeStats, type ContinentRow, type FlagEntry } from "@/lib/stats";
import { selectInBatches } from "@/lib/in-batches";
import { getScope } from "@/lib/scope";
import { buildStatsInput } from "@/lib/server/stats-input";
import type { ServerSupabase } from "@/lib/supabase/server";

export const UNESCO = unescoItems(unescoRows as unknown as UnescoRow[]);

export const BUILTIN_ITEMS: Record<BuiltinCollection, BuiltinItem[]> = { unesco: UNESCO, capitals: CAPITALS, wonders: WONDERS };

type Supa = Pick<ServerSupabase, "from">;

type MemoryLite = { id: string; title: string | null; date: string; trip_id: string; place_id: string | null; is_draft?: boolean };

/** Published memories of these trips, newest first. "*" so a database before 026 (no is_draft) still answers. */
async function loadMemories(supabase: Supa, tripIds: string[]): Promise<MemoryLite[]> {
  if (!tripIds.length) return [];
  const mem = await selectInBatches<MemoryLite>(tripIds, (ids) => supabase.from("memories").select("*").in("trip_id", ids));
  return (mem.data ?? []).filter((m) => !m.is_draft).sort((a, b) => b.date.localeCompare(a.date));
}

/** Memories with a position: their place's pin, else the first photo with GPS. A city alone is too coarse. */
async function memoryPoints(supabase: Supa, rows: MemoryLite[], placePins: Map<string, { lat: number; lng: number }>): Promise<Evidence["memories"]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [own, attached] = await Promise.all([
    selectInBatches<{ entity_id: string; lat: number | null; lng: number | null }>(ids, (b) => supabase.from("photos").select("entity_id, lat, lng").eq("entity_type", "memory").in("entity_id", b).not("lat", "is", null)),
    selectInBatches<{ memory_id: string | null; lat: number | null; lng: number | null }>(ids, (b) => supabase.from("photos").select("memory_id, lat, lng").in("memory_id", b).not("lat", "is", null)),
  ]);
  const gps = new Map<string, { lat: number; lng: number }>();
  for (const p of own.data ?? []) if (p.lat != null && p.lng != null && !gps.has(p.entity_id)) gps.set(p.entity_id, { lat: p.lat, lng: p.lng });
  for (const p of attached.data ?? []) if (p.memory_id && p.lat != null && p.lng != null && !gps.has(p.memory_id)) gps.set(p.memory_id, { lat: p.lat, lng: p.lng });
  return rows.flatMap((m) => {
    const at = (m.place_id && placePins.get(m.place_id)) || gps.get(m.id);
    return at ? [{ id: m.id, title: m.title, date: m.date, lat: at.lat, lng: at.lng, tripId: m.trip_id }] : [];
  });
}

export type CustomItemView = {
  id: string;
  key: string;
  name: string;
  countries: string[];
  lat: number | null;
  lng: number | null;
  status: ItemStatus | null;
  stored: StoredItem;
  order_index: number;
};
export type CustomCollectionView = CustomCollectionRow & { items: CustomItemView[] };

export type LinkOptions = {
  trips: { id: string; title: string; start: string | null; cities: { id: string; name: string; code: string }[] }[];
  places: { id: string; name: string; cityName: string; code: string; lat: number | null; lng: number | null; status: string; tripId: string | null }[];
  memories: { id: string; title: string | null; date: string; tripId: string }[];
};

export type CollectionsData = {
  missing: boolean;
  snapshot: string;
  builtin: Record<BuiltinCollection, ItemState[]>;
  suggestions: Suggestion[];
  custom: CustomCollectionView[];
  flags: FlagEntry[];
  continents: ContinentRow[];
  continentsVisited: number;
  links: LinkOptions;
};

/** Everything the Collections tab shows, lifetime (not filtered by year). Sample trips stay out. */
export async function loadCollections(): Promise<CollectionsData> {
  const { supabase, scope: full } = await getScope();
  const scope = { ...full, trips: full.trips.filter((t) => !t.is_sample) };
  const [{ input, g, collectionRows: stored }, memories] = await Promise.all([buildStatsInput(supabase, scope), loadMemories(supabase, scope.trips.map((t) => t.id))]);
  const model = buildModel(input);
  const view = computeStats(model, "all");

  const cityById = new Map(g.cities.map((c) => [c.id, c]));
  const stayTrip = new Map(g.countries.map((c) => [c.id, c.trip_id]));
  const cityPhase = new Map(model.cities.map((c) => [c.id, c.phase]));
  const tripStart = new Map(scope.trips.map((t) => [t.id, t.start_date]));
  const tripOf = (cityId: string) => stayTrip.get(cityById.get(cityId)?.trip_country_id ?? "") ?? null;
  const pins = new Map(g.places.filter((p) => p.lat != null && p.lng != null).map((p) => [p.id, { lat: p.lat!, lng: p.lng! }]));

  const evidence: Evidence = {
    places: g.places.map((p) => {
      const city = cityById.get(p.city_id);
      const tripId = tripOf(p.city_id);
      return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, visited: p.status === "visited", planned: cityPhase.get(p.city_id) === "planned", tripId, date: city?.arrive_date ?? (tripId ? (tripStart.get(tripId) ?? null) : null) };
    }),
    memories: await memoryPoints(supabase, memories, pins),
    cities: model.cities.map((c) => ({ id: c.id, name: c.name, code: c.code, lat: c.lat, lng: c.lng, phase: c.phase, tripId: c.tripId, date: c.arrive ?? c.depart })),
  };

  const rowsOf = (b: BuiltinCollection) => stored.items.filter((r) => r.builtin === b);
  const builtin = {
    unesco: itemStates("unesco", UNESCO, rowsOf("unesco"), evidence),
    capitals: itemStates("capitals", CAPITALS, rowsOf("capitals"), evidence),
    wonders: itemStates("wonders", WONDERS, rowsOf("wonders"), evidence),
  };
  const suggestions = [...suggestionsOf("unesco", builtin.unesco), ...suggestionsOf("capitals", builtin.capitals), ...suggestionsOf("wonders", builtin.wonders)];

  const custom = stored.collections.map((c) => ({
    ...c,
    items: stored.items
      .filter((r) => r.collection_id === c.id)
      .sort((a, b) => a.order_index - b.order_index || compareText(a.name, b.name))
      .map((r) => ({ id: r.id, key: r.item_key, name: r.name ?? "", countries: r.country_code ? [r.country_code] : [], lat: r.lat, lng: r.lng, status: r.status, stored: r, order_index: r.order_index })),
  }));

  const links: LinkOptions = {
    trips: scope.trips
      .filter((t) => t.status !== "cancelled")
      .map((t) => ({
        id: t.id,
        title: t.title,
        start: t.start_date,
        cities: g.cities.filter((c) => stayTrip.get(c.trip_country_id) === t.id).map((c) => ({ id: c.id, name: c.name, code: c.country_code })),
      })),
    places: g.places.map((p) => ({ id: p.id, name: p.name, cityName: p.city_name, code: p.country_code, lat: p.lat, lng: p.lng, status: p.status, tripId: tripOf(p.city_id) })),
    memories: memories.map((m) => ({ id: m.id, title: m.title, date: m.date, tripId: m.trip_id })),
  };

  return { missing: stored.missing, snapshot: COLLECTIONS_SNAPSHOT, builtin, suggestions, custom, flags: view.flags, continents: view.continents, continentsVisited: view.continentsVisited, links };
}

/**
 * The place drawer's prompt: UNESCO sites and wonders a Visited place is at, that I haven't marked Visited or
 * answered No to. Empty before 033_collections.sql.
 */
export async function placeSuggestions(supabase: Supa, place: { id: string; lat: number | null; lng: number | null; status: string }): Promise<{ collection: BuiltinCollection; key: string; name: string }[]> {
  if (place.status !== "visited" || place.lat == null || place.lng == null) return [];
  const near = [...itemsNear(UNESCO, place).map((i) => ({ collection: "unesco" as const, i })), ...itemsNear(WONDERS, place).map((i) => ({ collection: "wonders" as const, i }))];
  if (!near.length) return [];
  const res = await supabase.from("collection_items").select("builtin, item_key, status, dismissed_at").in("item_key", near.map((n) => n.i.key));
  if (res.error) return [];
  const done = new Set((res.data as { builtin: string | null; item_key: string; status: string | null; dismissed_at: string | null }[]).filter((r) => r.status === "visited" || r.dismissed_at).map((r) => `${r.builtin}|${r.item_key}`));
  return near.filter((n) => !done.has(`${n.collection}|${n.i.key}`)).map((n) => ({ collection: n.collection, key: n.i.key, name: n.i.name }));
}
