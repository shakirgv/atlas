/**
 * Airlines from OpenFlights (data/airlines.openflights.json, ODbL 1.0, kept as its own file: see
 * data/airlines.LICENSE.txt). ~45 KB, so the browser loads it only when an airline field needs it.
 * No logos or trademarks: an airline is shown as its code or initials in a plain badge.
 */

/** [iata, icao, name, country name] */
export type AirlineRow = [string, string, string, string];
export type AirlineInfo = { code: string; icao: string | null; name: string; country: string };

export const toAirline = (r: AirlineRow): AirlineInfo => ({ code: r[0], icao: r[1] || null, name: r[2], country: r[3] });

let pending: Promise<AirlineRow[]> | null = null;
/** Loads the dataset once (a separate chunk). */
export function loadAirlineRows(): Promise<AirlineRow[]> {
  pending ??= import("@/data/airlines.openflights.json").then((m) => m.default as unknown as AirlineRow[]);
  return pending;
}

/** The airline an IATA code names ("J2"), or null. The rows are sorted by code. */
export function airlineByCode(rows: AirlineRow[], code: string | null | undefined): AirlineInfo | null {
  const c = (code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2}$/.test(c)) return null;
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = rows[mid]![0];
    if (v === c) return toAirline(rows[mid]!);
    if (v < c) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Matches for a typed code or name: exact code first, then names that start with it, then any word. */
export function searchAirlines(rows: AirlineRow[], query: string, limit = 8): AirlineInfo[] {
  const q = fold(query.trim());
  if (!q) return [];
  const scored: { r: AirlineRow; s: number }[] = [];
  for (const r of rows) {
    const name = fold(r[2]);
    let s = -1;
    if (r[0].toLowerCase() === q || r[1].toLowerCase() === q) s = 0;
    else if (name.startsWith(q)) s = 1;
    else if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) s = 2;
    if (s >= 0) scored.push({ r, s });
  }
  scored.sort((a, b) => a.s - b.s || a.r[2].length - b.r[2].length);
  return scored.slice(0, limit).map((x) => toAirline(x.r));
}

/** The best name match for a carrier written out ("Azerbaijan Airlines", "AZAL"), or null. */
export function airlineByName(rows: AirlineRow[], name: string | null | undefined): AirlineInfo | null {
  const q = fold((name ?? "").trim());
  if (q.length < 3) return null;
  const exact = rows.find((r) => fold(r[2]) === q);
  if (exact) return toAirline(exact);
  const starts = rows.filter((r) => fold(r[2]).startsWith(`${q} `));
  return starts.length === 1 ? toAirline(starts[0]!) : null;
}

/** "J2 8015", "j28015", "TK335" → { code: "J2", number: "8015" }; null when it isn't a flight number. */
export function parseFlightNumber(raw: string | null | undefined): { code: string; number: string } | null {
  const m = (raw ?? "").trim().toUpperCase().match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?-?(\d{1,4}[A-Z]?)$/);
  return m ? { code: m[1]!, number: m[2]! } : null;
}

/** "J2 8015" from a code and number. */
export const formatFlightNumber = (code: string | null | undefined, number: string | null | undefined) => {
  const p = parseFlightNumber(`${code ?? ""}${number ?? ""}`) ?? parseFlightNumber(number);
  return p ? `${p.code} ${p.number}` : (number ?? "").trim();
};

/** What an airline badge shows: its IATA code, else the initials of its name ("Azerbaijan Airlines" → "AA"). */
export function airlineInitials(code: string | null | undefined, name: string | null | undefined): string {
  if (code && /^[A-Z0-9]{2}$/i.test(code)) return code.toUpperCase();
  const words = (name ?? "").split(/[\s-]+/).filter((w) => /^[\p{L}\d]/u.test(w));
  const letters = words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return letters;
}
