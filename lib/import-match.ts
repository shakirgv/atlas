/**
 * How an imported row is recognised as one you already have. Pure, so tests can check it. A key is null
 * when the row has too little to compare: such a row is always treated as new.
 */
export type ImportMode = "skip" | "merge" | "copy";
export const IMPORT_MODES: ImportMode[] = ["skip", "merge", "copy"];

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : v === null || v === undefined ? "" : String(v));

/** Key of a row within its (already mapped) parent. Parent ids must be the ids in this account. */
export const MATCH_KEYS: Partial<Record<string, (r: Row) => string | null>> = {
  trips: (r) => (s(r.title) ? `${s(r.title)}|${s(r.start_date)}` : null),
  trip_countries: (r) => (r.trip_id && r.country_code ? `${r.trip_id}|${s(r.country_code)}` : null),
  cities: (r) => (r.trip_country_id && s(r.name) ? `${r.trip_country_id}|${s(r.name)}` : null),
  places: (r) => (r.city_id && s(r.name) ? `${r.city_id}|${s(r.name)}` : null),
  expenses: (r) => (r.trip_id && r.date ? `${r.trip_id}|${s(r.date)}|${Number(r.amount)}|${s(r.currency)}|${s(r.title)}` : null),
  memories: (r) => (r.trip_id && r.date ? `${r.trip_id}|${s(r.date)}|${s(r.title)}` : null),
  bookings: (r) => (r.trip_id && s(r.title) ? `${r.trip_id}|${s(r.type)}|${s(r.title)}|${s(r.start_at)}` : null),
  documents: (r) => (s(r.title) ? `${s(r.type)}|${s(r.title)}|${s(r.expiry_date)}` : null),
};

export type ImportSummary = { added: Record<string, number>; matched: Record<string, number>; skipped: Record<string, number>; matchedTrips: string[] };
export const emptySummary = (): ImportSummary => ({ added: {}, matched: {}, skipped: {}, matchedTrips: [] });
export const bump = (m: Record<string, number>, k: string) => void (m[k] = (m[k] ?? 0) + 1);

/** "2 trips, 14 expenses" from a count map, in a fixed order. */
export function summarize(m: Record<string, number>) {
  const LABEL: Record<string, [string, string]> = {
    trips: ["trip", "trips"],
    trip_countries: ["country", "countries"],
    cities: ["city", "cities"],
    places: ["place", "places"],
    expenses: ["expense", "expenses"],
    memories: ["memory", "memories"],
    documents: ["document", "documents"],
    bookings: ["booking", "bookings"],
  };
  return Object.keys(LABEL)
    .filter((k) => m[k])
    .map((k) => `${m[k]} ${m[k] === 1 ? LABEL[k][0] : LABEL[k][1]}`)
    .join(", ");
}
