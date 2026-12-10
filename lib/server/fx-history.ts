import "server-only";
import { USER_AGENT } from "@/lib/config";

/**
 * Exchange rates on a past date, from the ECB reference rates (Frankfurter, no key). One request per
 * currency covers a whole date range. Weekends and holidays use the last rate before them. Null when
 * the currency isn't covered or the service can't be reached: callers then use today's rate.
 */
const cache = new Map<string, Map<string, number>>();

async function series(from: string, to: string, start: string, end: string): Promise<Map<string, number> | null> {
  const key = `${from}>${to}:${start}..${end}`;
  const hit = cache.get(key);
  if (hit) return hit;
  for (const host of ["https://api.frankfurter.dev/v1", "https://api.frankfurter.app"]) {
    try {
      const res = await fetch(`${host}/${start}..${end}?from=${from}&to=${to}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000), next: { revalidate: 86400 } });
      if (!res.ok) continue;
      const json = (await res.json()) as { rates?: Record<string, Record<string, number>> };
      if (!json.rates) continue;
      const map = new Map<string, number>();
      for (const [day, r] of Object.entries(json.rates)) if (typeof r[to] === "number") map.set(day, r[to]);
      if (cache.size > 200) cache.clear();
      cache.set(key, map);
      return map;
    } catch {
      // try the next host
    }
  }
  return null;
}

/** The rate on `date` or the closest earlier day in the series. */
export function rateOn(map: Map<string, number>, date: string): number | null {
  if (map.has(date)) return map.get(date)!;
  let best: string | null = null;
  for (const d of map.keys()) if (d <= date && (!best || d > best)) best = d;
  return best ? map.get(best)! : null;
}

/** 1 `from` in `to` on each of `dates`. Dates the service can't answer are left out. */
export async function historicalRates(from: string, to: string, dates: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (from === to) {
    for (const d of dates) out.set(d, 1);
    return out;
  }
  const sorted = [...new Set(dates)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!sorted.length) return out;
  // A week before the first date, so a Monday or a holiday still finds the rate before it.
  const first = new Date(`${sorted[0]}T00:00:00Z`);
  first.setUTCDate(first.getUTCDate() - 7);
  const today = new Date().toISOString().slice(0, 10);
  const last = sorted[sorted.length - 1] > today ? today : sorted[sorted.length - 1];
  const map = await series(from, to, first.toISOString().slice(0, 10), last);
  if (!map) return out;
  for (const d of sorted) {
    if (d > today) continue;
    const r = rateOn(map, d);
    if (r) out.set(d, r);
  }
  return out;
}
