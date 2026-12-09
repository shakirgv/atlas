/**
 * Airports with an IATA code (data/airports.json, trimmed from mwgg/Airports, MIT). The data is ~220 KB
 * gzipped, so the browser loads it only when an airport field or lookup needs it.
 */
import type { Endpoint } from "@/lib/booking-model";

/** [iata, name, city, country code, lat, lng, IANA zone] */
export type AirportRow = [string, string, string, string, number, number, string];

export type Airport = { code: string; name: string; city: string; country: string; lat: number; lng: number; tz: string };

export const toAirport = (r: AirportRow): Airport => ({ code: r[0], name: r[1], city: r[2], country: r[3], lat: r[4], lng: r[5], tz: r[6] });

let pending: Promise<AirportRow[]> | null = null;
/** Loads the dataset once (a separate chunk). */
export function loadAirports(): Promise<AirportRow[]> {
  pending ??= import("@/data/airports.json").then((m) => m.default as unknown as AirportRow[]);
  return pending;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "Heydar Aliyev International Airport" → "Heydar Aliyev Intl". */
export const shortAirportName = (name: string) => name.replace(/\bInternational\b/g, "Intl").replace(/\s+Airport$/i, "").trim();

/** "GYD · Heydar Aliyev Intl · Baku, AZ" */
export const airportLine = (a: Pick<Airport, "code" | "name" | "city" | "country">) => [a.code, shortAirportName(a.name), [a.city, a.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ");

/** Matches for a typed code, city or name: exact code first, then city, then a word of the name. */
export function searchAirports(rows: AirportRow[], query: string, limit = 8): Airport[] {
  const q = fold(query.trim());
  if (!q) return [];
  const scored: { r: AirportRow; s: number }[] = [];
  for (const r of rows) {
    let s = -1;
    const code = r[0].toLowerCase();
    if (code === q) s = 0;
    else {
      const city = fold(r[2]);
      const name = fold(r[1]);
      if (city === q) s = 1;
      else if (city.startsWith(q)) s = 2;
      else if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) s = 3;
      else if (q.length >= 3 && name.includes(q)) s = 4;
    }
    if (s < 0) continue;
    // Bigger airports first among equals: international ones, then shorter names.
    // Military fields, heliports and airstrips last: few bookings ever land there.
    const minor = /\b(RAF|air ?base|AFB|naval|army|military|heliport|airstrip|airfield)\b/i.test(r[1]);
    const bonus = minor ? 0.9 : /international/i.test(r[1]) ? 0 : 0.5;
    scored.push({ r, s: s + bonus });
  }
  scored.sort((a, b) => a.s - b.s || a.r[1].length - b.r[1].length);
  return scored.slice(0, limit).map((x) => toAirport(x.r));
}

/** The airport a code names ("GYD"), or null. */
export function airportByCode(rows: AirportRow[], code: string | null | undefined): Airport | null {
  const c = (code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) return null;
  // The rows are sorted by code.
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = rows[mid]![0];
    if (v === c) return toAirport(rows[mid]!);
    if (v < c) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/** An IATA code in a label: "GYD", "Baku (GYD)", "GYD Heydar Aliyev". */
export function codeInLabel(label: string | null | undefined): string | null {
  const m = (label ?? "").match(/(?:^|[\s(])([A-Z]{3})(?:$|[\s)·,])/);
  return m ? m[1]! : null;
}

export const airportEndpoint = (a: Airport): Endpoint => ({ code: a.code, name: a.name, city: a.city, country: a.country, lat: a.lat, lng: a.lng, tz: a.tz });
