/**
 * Collections in Stats: UNESCO World Heritage sites, capitals, the Seven Wonders and my own collections.
 * Pure rules, so they are tested (tests/collections.test.ts): no database, no DOM, no clock.
 *
 * - An item's status is what I set (Visited, Planned, Wishlist) or, with nothing set, Planned when one of my
 *   plans is near it (a planned place, a planned trip's city). Derived Planned is never stored.
 * - Visited is never set silently: a visited place, a memory or a visited city near an item becomes a
 *   suggestion ("Did you visit…?") that I answer Yes or No. No is remembered.
 */
import { continentOfCountry, isUnCountry, SEVEN_CONTINENTS, type Continent } from "@/lib/continents";
import { normalizeName } from "@/lib/normalize-name";
import { haversineKm } from "@/lib/utils";
import { compareText } from "@/lib/format";

export const BUILTIN_COLLECTIONS = ["unesco", "capitals", "wonders"] as const;
export type BuiltinCollection = (typeof BUILTIN_COLLECTIONS)[number];

export const ITEM_STATUSES = ["visited", "planned", "wishlist"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** A site is matched within 2 km, or within its own radius when Wikidata gives an area, up to 15 km. */
export const MATCH_RADIUS_KM = 2;
export const MAX_MATCH_RADIUS_KM = 15;

export type HeritageType = "cultural" | "natural" | "mixed";
const TYPE_CODE: Record<string, HeritageType> = { c: "cultural", n: "natural", m: "mixed" };

/** One item of a built-in collection, whatever the collection. `key` is the Wikidata id. */
export type BuiltinItem = {
  key: string;
  name: string;
  /** ISO codes; a transnational site has several. */
  countries: string[];
  lat: number;
  lng: number;
  /** From the site's area; 0 when unknown. */
  radiusKm: number;
  type?: HeritageType;
  year?: number;
};

/** data/unesco-sites.json rows: [id, name, "FR|ES", lat, lng, c|n|m, year, radiusKm]. */
export type UnescoRow = [string, string, string, number, number, string, number, number];
/** data/capitals.json rows: [id, name, countryCode, lat, lng]. */
export type CapitalRow = [string, string, string, number, number];

export function unescoItems(rows: readonly UnescoRow[]): BuiltinItem[] {
  return rows.map(([key, name, codes, lat, lng, type, year, radiusKm]) => ({ key, name, countries: codes.split("|").filter(Boolean), lat, lng, radiusKm, type: TYPE_CODE[type] ?? "cultural", year: year || undefined }));
}

/** Capitals of UN countries only, so the denominator matches the 195. */
export function capitalItems(rows: readonly CapitalRow[]): BuiltinItem[] {
  return rows.filter(([, , code]) => isUnCountry(code)).map(([key, name, code, lat, lng]) => ({ key, name, countries: [code], lat, lng, radiusKm: 0 }));
}

/** The New Seven Wonders of the World (2007) and the Great Pyramid of Giza, the one ancient wonder still standing. */
export const WONDERS: BuiltinItem[] = [
  { key: "Q12501", name: "Great Wall of China", countries: ["CN"], lat: 40.3588, lng: 116.0161, radiusKm: 0 },
  { key: "Q5788", name: "Petra", countries: ["JO"], lat: 30.3285, lng: 35.4444, radiusKm: 0 },
  { key: "Q79961", name: "Christ the Redeemer", countries: ["BR"], lat: -22.9519, lng: -43.2105, radiusKm: 0 },
  { key: "Q676203", name: "Machu Picchu", countries: ["PE"], lat: -13.1631, lng: -72.545, radiusKm: 0 },
  { key: "Q42732", name: "Chichén Itzá", countries: ["MX"], lat: 20.6843, lng: -88.5678, radiusKm: 0 },
  { key: "Q10285", name: "Colosseum", countries: ["IT"], lat: 41.8902, lng: 12.4922, radiusKm: 0 },
  { key: "Q9141", name: "Taj Mahal", countries: ["IN"], lat: 27.1751, lng: 78.0421, radiusKm: 0 },
  { key: "Q37200", name: "Great Pyramid of Giza", countries: ["EG"], lat: 29.9792, lng: 31.1342, radiusKm: 0 },
];

/** How close a point must be to count as being at the item. */
export function matchRadiusKm(item: Pick<BuiltinItem, "radiusKm">) {
  return Math.min(MAX_MATCH_RADIUS_KM, Math.max(MATCH_RADIUS_KM, item.radiusKm || 0));
}

type Point = { lat: number | null; lng: number | null };

/** Is the point at the item (within its match radius)? */
export function isNear(item: Pick<BuiltinItem, "lat" | "lng" | "radiusKm">, p: Point) {
  if (p.lat == null || p.lng == null) return false;
  // A quick latitude check first: one degree is ~111 km.
  if (Math.abs(item.lat - p.lat) > MAX_MATCH_RADIUS_KM / 100) return false;
  return haversineKm(item, { lat: p.lat, lng: p.lng }) <= matchRadiusKm(item);
}

/** Every item the point is at, nearest first. */
export function itemsNear<T extends Pick<BuiltinItem, "lat" | "lng" | "radiusKm">>(items: readonly T[], p: Point): T[] {
  if (p.lat == null || p.lng == null) return [];
  return items
    .filter((i) => isNear(i, p))
    .map((i) => ({ i, d: haversineKm(i, { lat: p.lat!, lng: p.lng! }) }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.i);
}

/** A city is a capital when the Wikidata id matches, or the name (accents and case ignored) and the country do. */
export function isCapitalCity(capital: Pick<BuiltinItem, "key" | "name" | "countries">, city: { name: string; code: string | null; wikidataId?: string | null }) {
  if (city.wikidataId && city.wikidataId === capital.key) return true;
  if (!city.code || !capital.countries.includes(city.code.toUpperCase())) return false;
  return normalizeName(city.name) === normalizeName(capital.name);
}

// ---------- evidence: what in Atlas points at an item ----------

export type EvidencePlace = { id: string; name: string; lat: number | null; lng: number | null; visited: boolean; planned: boolean; tripId: string | null; date: string | null };
export type EvidenceMemory = { id: string; title: string | null; date: string; lat: number | null; lng: number | null; tripId: string | null };
export type EvidenceCity = { id: string; name: string; code: string | null; lat: number | null; lng: number | null; phase: "completed" | "planned"; tripId: string | null; date: string | null; wikidataId?: string | null };
export type Evidence = { places: EvidencePlace[]; memories: EvidenceMemory[]; cities: EvidenceCity[] };

export type EvidenceRef = { kind: "place" | "memory" | "city"; id: string; name: string; date: string | null; tripId: string | null };

/** What I stored for an item (a collection_items row). */
export type StoredItem = {
  item_key: string;
  status: ItemStatus | null;
  visited_on: string | null;
  place_id: string | null;
  memory_id: string | null;
  trip_id: string | null;
  note: string | null;
  dismissed_at: string | null;
  updated_at?: string | null;
};

export type ItemState = {
  item: BuiltinItem;
  stored: StoredItem | null;
  /** What shows: my status, else derived Planned, else none. */
  status: ItemStatus | null;
  /** Planned only because a plan is near it (not stored). */
  derived: boolean;
  plannedBy: EvidenceRef | null;
  /** "Did you visit…?", when something visited points here and I haven't said Yes or No. */
  suggestion: EvidenceRef | null;
};

const earliest = (refs: EvidenceRef[]) => [...refs].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || compareText(a.name, b.name))[0] ?? null;

const placeRef = (p: EvidencePlace): EvidenceRef => ({ kind: "place", id: p.id, name: p.name, date: p.date, tripId: p.tripId });
const memoryRef = (m: EvidenceMemory): EvidenceRef => ({ kind: "memory", id: m.id, name: m.title ?? "", date: m.date, tripId: m.tripId });
const cityRef = (c: EvidenceCity): EvidenceRef => ({ kind: "city", id: c.id, name: c.name, date: c.date, tripId: c.tripId });

/** Visited and planned evidence for one item: by distance, or for capitals by city. */
export function evidenceFor(collection: BuiltinCollection, item: BuiltinItem, ev: Evidence): { visited: EvidenceRef[]; planned: EvidenceRef[] } {
  if (collection === "capitals") {
    const cities = ev.cities.filter((c) => isCapitalCity(item, c));
    return { visited: cities.filter((c) => c.phase === "completed").map(cityRef), planned: cities.filter((c) => c.phase === "planned").map(cityRef) };
  }
  const near = ev.places.filter((p) => isNear(item, p));
  return {
    visited: [...near.filter((p) => p.visited).map(placeRef), ...ev.memories.filter((m) => isNear(item, m)).map(memoryRef)],
    planned: near.filter((p) => !p.visited && p.planned).map(placeRef),
  };
}

/** Every item of a built-in collection with its status, derived Planned and suggestion. */
export function itemStates(collection: BuiltinCollection, items: readonly BuiltinItem[], stored: readonly StoredItem[], ev: Evidence): ItemState[] {
  const byKey = new Map(stored.map((s) => [s.item_key, s]));
  return items.map((item) => {
    const s = byKey.get(item.key) ?? null;
    const e = evidenceFor(collection, item, ev);
    const plannedBy = earliest(e.planned);
    const derived = !s?.status && plannedBy !== null;
    const suggestion = s?.status === "visited" || s?.dismissed_at ? null : earliest(e.visited);
    return { item, stored: s, status: s?.status ?? (plannedBy ? "planned" : null), derived, plannedBy: derived ? plannedBy : null, suggestion };
  });
}

export type Progress = { visited: number; planned: number; wishlist: number; total: number };

export function progressOf(states: readonly { status: ItemStatus | null }[]): Progress {
  const n = (s: ItemStatus) => states.filter((x) => x.status === s).length;
  return { visited: n("visited"), planned: n("planned"), wishlist: n("wishlist"), total: states.length };
}

export type Suggestion = { collection: BuiltinCollection; key: string; name: string; evidence: EvidenceRef };

/** The "To review" list, oldest evidence first. */
export function suggestionsOf(collection: BuiltinCollection, states: readonly ItemState[]): Suggestion[] {
  return states.flatMap((s) => (s.suggestion ? [{ collection, key: s.item.key, name: s.item.name, evidence: s.suggestion }] : [])).sort((a, b) => (a.evidence.date ?? "9999").localeCompare(b.evidence.date ?? "9999"));
}

/** What "Yes" stores: Visited, on the evidence's date, linked to it and its trip. */
export function acceptedFields(e: EvidenceRef): Pick<StoredItem, "status" | "visited_on" | "place_id" | "memory_id" | "trip_id"> {
  return { status: "visited", visited_on: e.date, place_id: e.kind === "place" ? e.id : null, memory_id: e.kind === "memory" ? e.id : null, trip_id: e.tripId };
}

// ---------- filters ----------

export type ItemFilter = { query?: string; country?: string | null; status?: ItemStatus | "none" | "all"; type?: HeritageType | "all" };

export function filterStates<T extends { item: { name: string; countries: string[]; type?: HeritageType }; status: ItemStatus | null }>(states: readonly T[], f: ItemFilter, countryName: (code: string) => string = (c) => c): T[] {
  const q = normalizeName(f.query ?? "");
  return states.filter((s) => {
    if (f.country && !s.item.countries.includes(f.country)) return false;
    if (f.status && f.status !== "all" && (f.status === "none" ? s.status !== null : s.status !== f.status)) return false;
    if (f.type && f.type !== "all" && s.item.type !== f.type) return false;
    if (q && !normalizeName(s.item.name).includes(q) && !s.item.countries.some((c) => normalizeName(countryName(c)).includes(q))) return false;
    return true;
  });
}

// ---------- badges ----------

/** One item I marked Visited, for the badges. `date` is the visit date, or when I marked it. */
export type CollectionVisit = { collection: BuiltinCollection; key: string; country: string | null; date: string };

/**
 * Continents whose every UN country's capital I visited. A country with two capitals (Bolivia, South Africa…)
 * needs one of them. Countries the dataset has no capital for don't block a continent.
 */
export function completeCapitalContinents(visitedCountries: ReadonlySet<string>, capitalCountries: readonly string[]): Continent[] {
  const byContinent = new Map<Continent, Set<string>>();
  for (const code of capitalCountries) {
    const c = continentOfCountry(code);
    if (c && isUnCountry(code)) (byContinent.get(c) ?? byContinent.set(c, new Set()).get(c)!).add(code);
  }
  return SEVEN_CONTINENTS.filter((c) => {
    const all = byContinent.get(c);
    return all && all.size > 0 && [...all].every((code) => visitedCountries.has(code));
  });
}
