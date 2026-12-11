/**
 * The seven continents and which one each country or territory belongs to. The mapping is one data file,
 * lib/data/continents.json, built from world-countries' regions with the Americas split in two:
 * "South America" is the South America subregion, everything else in the Americas (Caribbean and Central
 * America included) is North America.
 */
import continentOf from "@/lib/data/continents.json";
import { COUNTRIES } from "@/lib/countries";
import { UN_RECOGNISED_CODES } from "@/lib/map-export";
import { compareText, regionName } from "@/lib/format";

export const SEVEN_CONTINENTS = ["Africa", "Antarctica", "Asia", "Europe", "North America", "Oceania", "South America"] as const;
export type Continent = (typeof SEVEN_CONTINENTS)[number];

const MAP = continentOf as Record<string, Continent>;

/** UN M.49 codes, so Intl.DisplayNames names continents (and "Americas") in the interface language. */
const M49: Record<string, string> = { Africa: "002", Antarctica: "010", Asia: "142", Europe: "150", "North America": "003", Oceania: "009", "South America": "005", Americas: "019" };
/** "Europe" → "Европа". Continents are stable ids in code; this is only their label. */
export const continentLabel = (c: string) => (M49[c] ? regionName(M49[c]) : null) ?? c;

export function continentOfCountry(code: string | null | undefined): Continent | null {
  if (!code) return null;
  return MAP[code.trim().toUpperCase()] ?? null;
}

/** True for the 195 UN-recognised countries; false for territories such as Greenland or Hong Kong. */
export const isUnCountry = (code: string) => UN_RECOGNISED_CODES.has(code);

/** The 195 countries per continent, sorted by name. Antarctica has none. */
export const UN_COUNTRIES_BY_CONTINENT: Record<Continent, string[]> = Object.fromEntries(
  SEVEN_CONTINENTS.map((c) => [
    c,
    COUNTRIES.filter((x) => isUnCountry(x.cca2) && MAP[x.cca2] === c)
      .sort((a, b) => compareText(a.name, b.name))
      .map((x) => x.cca2),
  ]),
) as Record<Continent, string[]>;

/** All 195, sorted by name. */
export const UN_COUNTRY_CODES: string[] = COUNTRIES.filter((c) => isUnCountry(c.cca2))
  .sort((a, b) => compareText(a.name, b.name))
  .map((c) => c.cca2);
