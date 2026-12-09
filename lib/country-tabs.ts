/**
 * The country page's two rows of tabs: five top-level groups, three of them with sub-tabs.
 * The URL keeps both (?tab=plan&sub=itinerary); the flat names of the old single row map onto them.
 * Pure: server, browser and tests.
 */

export const COUNTRY_GROUPS = {
  overview: [],
  plan: ["cities", "itinerary", "places"],
  prepare: ["entry", "essentials", "documents"],
  budget: [],
  journal: ["memories", "notes"],
} as const satisfies Record<string, readonly string[]>;

export type CountryGroup = keyof typeof COUNTRY_GROUPS;
export type CountrySub = (typeof COUNTRY_GROUPS)[CountryGroup][number];
export type CountryTab = { tab: CountryGroup; sub: CountrySub | null };

const GROUPS = Object.keys(COUNTRY_GROUPS) as CountryGroup[];
const isGroup = (v: string): v is CountryGroup => (GROUPS as string[]).includes(v);

/** The group a sub-tab (or an old flat tab name) belongs to. */
export function groupOf(sub: string): CountryGroup | null {
  return GROUPS.find((g) => (COUNTRY_GROUPS[g] as readonly string[]).includes(sub)) ?? null;
}

/** Any ?tab / ?sub pair, old or new, to a valid place. Unknown values fall back to the group's first sub-tab, or Overview. */
export function resolveCountryTab(tab: string | null | undefined, sub?: string | null): CountryTab {
  const t = (tab ?? "").toLowerCase();
  const s = (sub ?? "").toLowerCase();
  if (isGroup(t)) {
    const subs = COUNTRY_GROUPS[t] as readonly string[];
    if (!subs.length) return { tab: t, sub: null };
    return { tab: t, sub: (subs.includes(s) ? s : subs[0]) as CountrySub };
  }
  // An old flat link such as ?tab=itinerary.
  const g = groupOf(t);
  return g ? { tab: g, sub: t as CountrySub } : { tab: "overview", sub: null };
}

/** True when the URL used an old flat name or an incomplete pair, so it should be rewritten. */
export function isLegacyCountryTab(tab: string | null | undefined, sub?: string | null) {
  if (!tab) return false;
  const r = resolveCountryTab(tab, sub);
  return r.tab !== tab || (r.sub ?? null) !== (sub ?? null);
}

/** "?tab=plan&sub=itinerary", for links into the country page. */
export function countryTabQuery(target: string) {
  const r = resolveCountryTab(target);
  return r.sub ? `tab=${r.tab}&sub=${r.sub}` : `tab=${r.tab}`;
}

/** Link to one tab of a country stop. Takes a group or a sub-tab name. */
export function countryTabHref(tripCountryId: string, target: string) {
  return `/countries/${tripCountryId}?${countryTabQuery(target)}`;
}
