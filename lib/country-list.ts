import { tr } from "@/lib/i18n";
import { daysBetween, todayIso } from "@/lib/dates";
import { needsReverify } from "@/lib/entry";
import { matchesName } from "@/lib/normalize-name";
import type { DisplayStatus } from "@/lib/types";
import { compareText } from "@/lib/format";

export type ListView = "grid" | "list";
export type ListSort = "route" | "date" | "name";

/** Everything the Countries list can be narrowed by. It lives in the address, so going back finds it there. */
export type ListFilters = {
  query: string;
  status: DisplayStatus | "all";
  continent: string;
  trip: string;
  sort: ListSort;
  view: ListView;
  missingDates: boolean;
  missingItinerary: boolean;
};

const STATUSES: readonly string[] = ["all", "ongoing", "planned", "visited", "wishlist"];

/** A hand-edited or out-of-date address falls back to the default instead of hiding the whole list. */
export function parseListFilters(params: { get(name: string): string | null }, known: { continents: string[]; tripIds: string[] }): ListFilters {
  const status = params.get("status") ?? "";
  const sort = params.get("sort");
  const continent = params.get("continent") ?? "";
  const trip = params.get("trip") ?? "";
  return {
    query: params.get("q") ?? "",
    status: STATUSES.includes(status) ? (status as ListFilters["status"]) : "all",
    continent: known.continents.includes(continent) ? continent : "all",
    trip: known.tripIds.includes(trip) ? trip : "all",
    sort: sort === "date" || sort === "name" ? sort : "route",
    view: params.get("view") === "list" ? "list" : "grid",
    missingDates: params.get("missing_dates") === "1",
    missingItinerary: params.get("missing_itinerary") === "1",
  };
}

/** Only what differs from the defaults, so an untouched list keeps a clean address. */
export function listFiltersToQuery(f: ListFilters) {
  const p = new URLSearchParams();
  if (f.query) p.set("q", f.query);
  if (f.status !== "all") p.set("status", f.status);
  if (f.continent !== "all") p.set("continent", f.continent);
  if (f.trip !== "all") p.set("trip", f.trip);
  if (f.sort !== "route") p.set("sort", f.sort);
  if (f.view !== "grid") p.set("view", f.view);
  if (f.missingDates) p.set("missing_dates", "1");
  if (f.missingItinerary) p.set("missing_itinerary", "1");
  return p.toString();
}

export type ItineraryStats = { days: number; planned: number };

/** A generated day is only a placeholder: a day counts as planned once it has a title, notes or a stop. */
export function itineraryStats(days: { id: string; trip_country_id: string; title: string | null; notes: string | null }[], items: { day_id: string }[]) {
  const withStops = new Set(items.map((i) => i.day_id));
  const out: Record<string, ItineraryStats> = {};
  for (const d of days) {
    const s = (out[d.trip_country_id] ??= { days: 0, planned: 0 });
    s.days++;
    if (d.title || d.notes || withStops.has(d.id)) s.planned++;
  }
  return out;
}

export function isMissingDates(c: { arrive_date: string | null; depart_date: string | null }) {
  return !c.arrive_date || !c.depart_date;
}

export function isMissingItinerary(stats: ItineraryStats | undefined) {
  return !stats?.planned;
}

type ListCountry = { id: string; name: string; display: DisplayStatus; region: string; trip_id: string; arrive_date: string | null; depart_date: string | null; tripIds?: string[] };

export function filterCountries<T extends ListCountry>(countries: T[], f: ListFilters, stats: Record<string, ItineraryStats>): T[] {
  const list = countries.filter(
    (c) =>
      (f.status === "all" || c.display === f.status) &&
      (f.continent === "all" || c.region === f.continent) &&
      (f.trip === "all" || c.trip_id === f.trip || Boolean(c.tripIds?.includes(f.trip))) &&
      (!f.missingDates || isMissingDates(c)) &&
      (!f.missingItinerary || isMissingItinerary(stats[c.id])) &&
      matchesName(c.name, f.query),
  );
  if (f.sort === "name") return [...list].sort((a, b) => compareText(a.name, b.name));
  if (f.sort === "date") return [...list].sort((a, b) => (a.arrive_date ?? "9999").localeCompare(b.arrive_date ?? "9999"));
  return list;
}

/** Position on each trip's route, whatever the list is filtered or sorted by. */
export function routeNumbers(countries: { id: string; trip_id: string }[]) {
  const seen: Record<string, number> = {};
  return Object.fromEntries(countries.map((c) => [c.id, (seen[c.trip_id] = (seen[c.trip_id] ?? 0) + 1)]));
}

/** Planned days against the stay. Without dates there is no stay, so the existing days are the whole. */
export function itineraryProgress(c: { arrive_date: string | null; depart_date: string | null }, stats: ItineraryStats | undefined) {
  const stay = daysBetween(c.arrive_date, c.depart_date);
  const total = stay || (stats?.days ?? 0);
  const planned = Math.min(stats?.planned ?? 0, total);
  return { planned, total, percent: total ? (planned / total) * 100 : 0 };
}

/* ------------------------------------------------------------------ */
/* Card footer: cities, days, places, budget, entry and prep per stop */
/* ------------------------------------------------------------------ */

export type EntryBadge = { tone: "good" | "bad" | "muted"; type: string; label: string };

export type CardPrep = { percent: number; open: { label: string; detail: string }[] };

export type CountryCardStats = {
  cities: number;
  /** Itinerary days, or the length of the stay when no days exist yet. */
  days: number;
  places: number;
  /** Planned estimates for this stop, in the base currency. */
  estimated: number;
  /** The stop's budget cap; null = none set. */
  cap: number | null;
  entry: EntryBadge;
  /** The entry rules are due for another check (see needsReverify). */
  reverify: boolean;
  prep: CardPrep;
};

type StatsInput = {
  countries: { id: string; arrive_date: string | null; depart_date: string | null; budget: number | null }[];
  cities: { id: string; trip_country_id: string }[];
  days: { id: string; trip_country_id: string; city_id: string | null; title: string | null; notes: string | null }[];
  items: { day_id: string }[];
  places: { city_id: string }[];
  expenses: { kind: string; trip_country_id: string | null; amount_base: number | string }[];
  entries: { trip_country_id: string; requirement_type: string; status: string; document_id: string | null; last_verified_on?: string | null }[];
  documents: { trip_country_id: string | null }[];
  /** Required document slots per stop, filled / total (lib/document-slots). Without it, any linked document counts. */
  slots?: Record<string, { filled: number; total: number }>;
  today?: string;
};

const ENTRY_LABEL: Record<string, string> = {
  get visa_free() { return tr("countries.list.entryLabel.visa_free"); },
  get e_visa() { return tr("countries.list.entryLabel.e_visa"); },
  get visa_on_arrival() { return tr("countries.list.entryLabel.visa_on_arrival"); },
  get visa_required() { return tr("enums.expenseCategory.visa"); },
  get other() { return tr("countries.list.entryLabel.other"); },
};

/** "Visa free ✓", "Visa needed ✗" or "Not checked": what the Entry tab says, in one word or two. */
export function entryBadge(req: { requirement_type: string; status: string } | null | undefined): EntryBadge {
  const type = req?.requirement_type ?? "not_checked";
  if (!ENTRY_LABEL[type]) return { tone: "muted", type: "not_checked", label: tr("countries.card.entryNotChecked") };
  const settled = req!.status === "not_needed" || req!.status === "approved" || type === "visa_free";
  return { tone: settled ? "good" : "bad", type, label: settled ? `${ENTRY_LABEL[type]} ✓` : tr("countries.card.entryNeeded", { type: ENTRY_LABEL[type] }) };
}

/**
 * How ready one stop is, from four checks of equal weight: cities with days planned, entry verified,
 * estimates added, documents linked. Never 100% while a check is open.
 */
export function countryPrep(p: { cities: number; citiesPlanned: number; entryVerified: boolean; estimates: boolean; documents: boolean | { filled: number; total: number } }): CardPrep {
  const docs = typeof p.documents === "boolean" ? { share: Number(p.documents), detail: "" } : { share: p.documents.total ? p.documents.filled / p.documents.total : 1, detail: tr("common.countOfTotal", { done: p.documents.filled, total: p.documents.total }) };
  const checks = [
    { label: tr("countries.card.stepPlanDays"), share: p.cities ? p.citiesPlanned / p.cities : 0, detail: p.cities ? tr("common.countOfTotal", { done: p.citiesPlanned, total: p.cities }) : tr("countries.card.addCityFirst") },
    { label: tr("countries.card.stepVerifyEntry"), share: Number(p.entryVerified), detail: "" },
    { label: tr("countries.card.stepEstimates"), share: Number(p.estimates), detail: "" },
    { label: tr("countries.card.stepDocuments"), share: docs.share, detail: docs.detail },
  ];
  const open = checks.filter((c) => c.share < 1);
  const raw = Math.round((checks.reduce((s, c) => s + c.share, 0) / checks.length) * 100);
  return { percent: open.length ? Math.min(99, raw) : raw, open: open.map(({ label, detail }) => ({ label, detail })) };
}

export function countryCardStats(input: StatsInput): Record<string, CountryCardStats> {
  const cityCountry = new Map(input.cities.map((c) => [c.id, c.trip_country_id]));
  const withStops = new Set(input.items.map((i) => i.day_id));
  const plannedCities = new Set(input.days.filter((d) => d.city_id && (d.title || d.notes || withStops.has(d.id))).map((d) => d.city_id!));
  const out: Record<string, CountryCardStats> = {};
  for (const c of input.countries) {
    const cityIds = input.cities.filter((x) => x.trip_country_id === c.id).map((x) => x.id);
    const days = input.days.filter((d) => d.trip_country_id === c.id).length;
    const estimates = input.expenses.filter((e) => e.kind === "planned" && e.trip_country_id === c.id);
    const req = input.entries.find((e) => e.trip_country_id === c.id) ?? null;
    const badge = entryBadge(req);
    out[c.id] = {
      cities: cityIds.length,
      days: days || daysBetween(c.arrive_date, c.depart_date),
      places: input.places.filter((p) => cityCountry.get(p.city_id) === c.id).length,
      estimated: estimates.reduce((s, e) => s + Number(e.amount_base), 0),
      cap: c.budget != null && Number(c.budget) > 0 ? Number(c.budget) : null,
      entry: badge,
      reverify: ["approved", "not_checked"].includes(req?.status ?? "not_checked") ? false : needsReverify(req?.last_verified_on, c.arrive_date, input.today ?? todayIso()),
      prep: countryPrep({
        cities: cityIds.length,
        citiesPlanned: cityIds.filter((id) => plannedCities.has(id)).length,
        entryVerified: badge.tone === "good",
        estimates: estimates.length > 0,
        documents: input.slots?.[c.id] ?? (Boolean(req?.document_id) || input.documents.some((d) => d.trip_country_id === c.id)),
      }),
    };
  }
  return out;
}

/* ------------------------------------------- */
/* "All trips": one card per country, merged   */
/* ------------------------------------------- */

const DISPLAY_RANK: Record<DisplayStatus, number> = { wishlist: 1, planned: 2, visited: 3, ongoing: 4 };

type MergeCountry = { id: string; code: string; trip_id: string; display: DisplayStatus };

export type MergedCountry<T> = T & { stopIds: string[]; tripIds: string[] };

/**
 * Every country once, across all trips that are not dreams, in the order given. A country that sits only
 * in dream trips is a wishlist country and joins the end. The card opens the stop in `preferTripId`
 * when there is one, else the first; the status is the strongest of all stops.
 */
export function mergeCountries<T extends MergeCountry>(countries: T[], dreamTripIds: ReadonlySet<string>, preferTripId: string | null): MergedCountry<T>[] {
  const groups = new Map<string, T[]>();
  const real = countries.filter((c) => !dreamTripIds.has(c.trip_id));
  const realCodes = new Set(real.map((c) => c.code));
  const wish = countries.filter((c) => dreamTripIds.has(c.trip_id) && !realCodes.has(c.code));
  for (const c of [...real, ...wish]) {
    const g = groups.get(c.code);
    if (g) g.push(c);
    else groups.set(c.code, [c]);
  }
  return [...groups.values()].map((stops) => {
    const lead = stops.find((s) => s.trip_id === preferTripId) ?? stops[0]!;
    const dreamOnly = stops.every((s) => dreamTripIds.has(s.trip_id));
    const display = dreamOnly ? "wishlist" : stops.reduce<DisplayStatus>((a, s) => (DISPLAY_RANK[s.display] > DISPLAY_RANK[a] ? s.display : a), lead.display);
    return { ...lead, display, stopIds: stops.map((s) => s.id), tripIds: [...new Set(stops.map((s) => s.trip_id))] };
  });
}

/** A merged card adds up its stops; entry and prep are the opened stop's. */
export function mergeCardStats(stats: Record<string, CountryCardStats>, leadId: string, stopIds: string[]): CountryCardStats | undefined {
  const lead = stats[leadId];
  if (!lead || stopIds.length < 2) return lead;
  const all = stopIds.flatMap((id) => (stats[id] ? [stats[id]] : []));
  const caps = all.flatMap((s) => (s.cap != null ? [s.cap] : []));
  return {
    ...lead,
    cities: all.reduce((s, x) => s + x.cities, 0),
    days: all.reduce((s, x) => s + x.days, 0),
    places: all.reduce((s, x) => s + x.places, 0),
    estimated: all.reduce((s, x) => s + x.estimated, 0),
    cap: caps.length ? caps.reduce((a, b) => a + b, 0) : null,
  };
}
