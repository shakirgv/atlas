import "server-only";
import rows from "@/data/airports.json";
import { normalizeName } from "@/lib/normalize-name";
import { airportByCode, type Airport, type AirportRow } from "@/lib/airports";

const ROWS = rows as unknown as AirportRow[];

/** The airport for an IATA code, on the server (where the dataset is always at hand). */
export const serverAirport = (code: string | null | undefined): Airport | null => airportByCode(ROWS, code);

/** The airport of a city when it has exactly one (international one, if several): "Kazan" → "KZN". Moscow has three: null. */
export function airportForCity(city: string, countryCode: string | null): string | null {
  const want = normalizeName(city);
  if (!want) return null;
  const hits = ROWS.filter((r) => (!countryCode || r[3] === countryCode) && normalizeName(r[2]) === want);
  if (hits.length === 1) return hits[0]![0];
  const intl = hits.filter((r) => /international/i.test(r[1]));
  return intl.length === 1 ? intl[0]![0] : null;
}
