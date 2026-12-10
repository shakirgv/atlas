/** Which rows the background job works on next, and in what order. Pure, for tests. */

export const MAX_ATTEMPTS = 5;
/** An "error" row waits this long before it is tried again. */
export const RETRY_AFTER_MS = 60 * 60 * 1000;

export type Tracked = { status: string | null; attempts: number; checkedAt: string | null };

/** Never tried, or a temporary error that is due for another go. "found" and "not_found" are final. */
export function isDue(t: Tracked, now: number) {
  if (t.status === null) return true;
  if (t.status !== "error" || t.attempts >= MAX_ATTEMPTS) return false;
  return !t.checkedAt || now - new Date(t.checkedAt).getTime() >= RETRY_AFTER_MS;
}

/** Gave up: listed in Settings for a manual fix. */
export const isFailed = (t: Tracked) => t.status === "not_found" || (t.status === "error" && t.attempts >= MAX_ATTEMPTS);

/** Set by "Ignore" in Settings: never tried again and never listed. */
export const IGNORED = "ignored";

/** Next status after an attempt. An error that has used up its attempts stays "error" but is no longer due. */
export function nextTracking(prevAttempts: number, outcome: "found" | "not_found" | "error", reason: string | null, now: number) {
  return { status: outcome, attempts: prevAttempts + 1, error: outcome === "found" ? null : reason?.slice(0, 500) ?? null, at: new Date(now).toISOString() };
}

export type RouteRow = { id: string; trip_id: string; order_index: number };
export type TripRow = { id: string; start_date: string | null; end_date?: string | null; created_at: string };

/**
 * Route rank of each trip_country. Trips whose start is nearest come first: ongoing and upcoming trips by
 * start date, then past trips (most recent first), then undated ones (oldest first). Countries follow
 * their order_index within the trip. Lower comes first.
 */
export function countryRanks(trips: TripRow[], countries: RouteRow[], today: string = new Date().toISOString().slice(0, 10)) {
  const live = (t: TripRow) => Boolean(t.start_date && (t.start_date >= today || (t.end_date && t.end_date >= today)));
  const tripOrder = [...trips].sort((a, b) => {
    const la = live(a);
    const lb = live(b);
    if (la !== lb) return la ? -1 : 1;
    if (a.start_date && b.start_date) return la ? a.start_date.localeCompare(b.start_date) : b.start_date.localeCompare(a.start_date);
    if (a.start_date) return -1;
    if (b.start_date) return 1;
    return a.created_at.localeCompare(b.created_at);
  });
  const tripRank = new Map(tripOrder.map((t, i) => [t.id, i]));
  const sorted = [...countries].sort((a, b) => (tripRank.get(a.trip_id) ?? 1e9) - (tripRank.get(b.trip_id) ?? 1e9) || a.order_index - b.order_index);
  return new Map(sorted.map((c, i) => [c.id, i]));
}

/** Cities ranked by their country's rank, then their own order_index. */
export function cityRanks(countryRank: Map<string, number>, cities: { id: string; trip_country_id: string; order_index: number }[]) {
  const sorted = [...cities].sort(
    (a, b) => (countryRank.get(a.trip_country_id) ?? 1e9) - (countryRank.get(b.trip_country_id) ?? 1e9) || a.order_index - b.order_index,
  );
  return new Map(sorted.map((c, i) => [c.id, i]));
}

/** The first `size` due rows by rank. */
export function pickBatch<T extends { id: string }>(rows: T[], rank: (row: T) => number, tracked: (row: T) => Tracked, size: number, now: number): T[] {
  return rows
    .filter((r) => isDue(tracked(r), now))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, Math.max(0, size));
}
