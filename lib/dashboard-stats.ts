import { daysOnTheRoad } from "@/lib/trip";

export type StatRows = {
  trips: { id: string; total_budget: number | null }[];
  countries: { id: string; trip_id: string; country_code: string; status: string; arrive_date: string | null; depart_date: string | null; budget: number | null }[];
  cities: { id: string; trip_country_id: string }[];
  places: { id: string; city_id: string; status: string }[];
  memories: { id: string; trip_id: string }[];
  photos: { id: string; entity_type: string; entity_id: string; memory_id?: string | null }[];
  expenses: { trip_id: string; kind: string; amount_base: number | string }[];
};

export type Stats = {
  visited: number;
  planned: number;
  cities: number;
  daysOnRoad: number;
  placesVisited: number;
  places: number;
  photos: number;
  photosInMemories: number;
  spent: number;
  budgeted: number;
};

/** Which trip each photo belongs to, by the page it sits on. */
export function photoTrips(rows: StatRows): Map<string, string> {
  const owner = new Map<string, string>();
  for (const t of rows.trips) owner.set(t.id, t.id);
  for (const c of rows.countries) owner.set(c.id, c.trip_id);
  for (const c of rows.cities) owner.set(c.id, owner.get(c.trip_country_id) ?? "");
  for (const p of rows.places) owner.set(p.id, owner.get(p.city_id) ?? "");
  for (const m of rows.memories) owner.set(m.id, m.trip_id);
  return new Map(rows.photos.flatMap((p) => (owner.get(p.entity_id) ? [[p.id, owner.get(p.entity_id)!] as const] : [])));
}

export const inMemory = (p: { entity_type: string; memory_id?: string | null }) => p.entity_type === "memory" || Boolean(p.memory_id);

/** The stat cards' numbers for the given trips. */
export function computeStats(rows: StatRows, tripIds: string[]): Stats {
  const wanted = new Set(tripIds);
  const countries = rows.countries.filter((c) => wanted.has(c.trip_id));
  const countryIds = new Set(countries.map((c) => c.id));
  const cities = rows.cities.filter((c) => countryIds.has(c.trip_country_id));
  const cityIds = new Set(cities.map((c) => c.id));
  const places = rows.places.filter((p) => cityIds.has(p.city_id));
  const tripOf = photoTrips(rows);
  const photos = rows.photos.filter((p) => wanted.has(tripOf.get(p.id) ?? ""));
  const codes = (keep: (status: string) => boolean) => new Set(countries.filter((c) => keep(c.status)).map((c) => c.country_code.trim())).size;
  // A trip without a total is budgeted at what its country caps add up to.
  const budgeted = rows.trips
    .filter((t) => wanted.has(t.id))
    .reduce((sum, t) => sum + (Number(t.total_budget ?? 0) || countries.filter((c) => c.trip_id === t.id).reduce((s, c) => s + Number(c.budget ?? 0), 0)), 0);
  return {
    visited: codes((s) => s === "visited"),
    planned: codes((s) => s !== "visited"),
    cities: cities.length,
    daysOnRoad: daysOnTheRoad(countries),
    placesVisited: places.filter((p) => p.status === "visited").length,
    places: places.length,
    photos: photos.length,
    photosInMemories: photos.filter(inMemory).length,
    spent: rows.expenses.filter((e) => e.kind === "actual" && wanted.has(e.trip_id)).reduce((s, e) => s + Number(e.amount_base), 0),
    budgeted,
  };
}
