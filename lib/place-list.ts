import { tr } from "@/lib/i18n";
import { todayIso } from "@/lib/dates";
import { matchesName } from "@/lib/normalize-name";
import { PLACE_CATEGORIES, PLACE_STATUSES, type PlaceCategory, type PlaceStatus, type StopType } from "@/lib/types";

export const PLACE_SORTS = ["default", "must"] as const;
export type PlaceSort = (typeof PLACE_SORTS)[number];

export const PLACE_VIEWS = ["grid", "table", "map"] as const;
export type PlaceView = (typeof PLACE_VIEWS)[number];

/** Everything the Places page can be narrowed by. It lives in the address, so it holds across Cards, Table and Map and survives a reload. */
export type PlaceListFilters = {
  query: string;
  country: string;
  city: string;
  category: PlaceCategory | "all";
  status: PlaceStatus | "all";
  notInItinerary: boolean;
  missingPin: boolean;
  missingCover: boolean;
  /** Tickets that are needed and not booked yet. */
  ticketsToBook: boolean;
  mustSee: boolean;
  sort: PlaceSort;
  view: PlaceView;
};

export const DEFAULT_PLACE_FILTERS: PlaceListFilters = {
  query: "",
  country: "all",
  city: "all",
  category: "all",
  status: "all",
  notInItinerary: false,
  missingPin: false,
  missingCover: false,
  ticketsToBook: false,
  mustSee: false,
  sort: "default",
  view: "grid",
};

/** The address keys this list owns. Anything else in the address, such as the open place, is left alone. */
export const PLACE_FILTER_KEYS = ["q", "country", "city", "category", "status", "unscheduled", "no_pin", "no_cover", "tickets", "must", "sort", "view"] as const;

type CityRef = { id: string; trip_country_id: string };

/** A hand-edited or out-of-date address falls back to the default instead of hiding the whole list. */
export function parsePlaceFilters(params: { get(name: string): string | null }, known: { countryIds: string[]; cities: CityRef[] }): PlaceListFilters {
  const country = params.get("country") ?? "";
  const city = params.get("city") ?? "";
  const category = params.get("category") ?? "";
  const status = params.get("status") ?? "";
  const view = params.get("view") ?? "";
  const cityRow = known.cities.find((c) => c.id === city);
  const countryOk = known.countryIds.includes(country);
  return {
    query: params.get("q") ?? "",
    country: countryOk ? country : "all",
    // A city outside the chosen country would show nothing, so it gives way.
    city: cityRow && (!countryOk || cityRow.trip_country_id === country) ? city : "all",
    category: (PLACE_CATEGORIES as readonly string[]).includes(category) ? (category as PlaceCategory) : "all",
    status: (PLACE_STATUSES as readonly string[]).includes(status) ? (status as PlaceStatus) : "all",
    notInItinerary: params.get("unscheduled") === "1",
    missingPin: params.get("no_pin") === "1",
    missingCover: params.get("no_cover") === "1",
    ticketsToBook: params.get("tickets") === "1",
    mustSee: params.get("must") === "1",
    sort: params.get("sort") === "must" ? "must" : "default",
    view: (PLACE_VIEWS as readonly string[]).includes(view) ? (view as PlaceView) : "grid",
  };
}

/** Only what differs from the defaults, so an untouched list keeps a clean address. */
export function placeFiltersToParams(f: PlaceListFilters) {
  const p = new URLSearchParams();
  if (f.query) p.set("q", f.query);
  if (f.country !== "all") p.set("country", f.country);
  if (f.city !== "all") p.set("city", f.city);
  if (f.category !== "all") p.set("category", f.category);
  if (f.status !== "all") p.set("status", f.status);
  if (f.notInItinerary) p.set("unscheduled", "1");
  if (f.missingPin) p.set("no_pin", "1");
  if (f.missingCover) p.set("no_cover", "1");
  if (f.ticketsToBook) p.set("tickets", "1");
  if (f.mustSee) p.set("must", "1");
  if (f.sort !== "default") p.set("sort", f.sort);
  if (f.view !== "grid") p.set("view", f.view);
  return p;
}

/** Puts the filters into an existing address, keeping whatever else it holds (the open place). */
export function mergePlaceFilters(search: string, f: PlaceListFilters) {
  const next = new URLSearchParams(search);
  for (const k of PLACE_FILTER_KEYS) next.delete(k);
  placeFiltersToParams(f).forEach((v, k) => next.set(k, v));
  return next.toString();
}

/** Picking a country narrows the cities, so a city from another country is let go. */
export function withCountry(f: PlaceListFilters, country: string, cities: CityRef[]): PlaceListFilters {
  const city = cities.find((c) => c.id === f.city);
  return { ...f, country, city: country === "all" || city?.trip_country_id === country ? f.city : "all" };
}

/** The cities the City filter offers: the chosen country's, or every one. */
export function citiesInCountry<T extends CityRef>(cities: T[], country: string): T[] {
  return country === "all" ? cities : cities.filter((c) => c.trip_country_id === country);
}

export const hasPin = (p: { lat: number | null; lng: number | null }) => p.lat != null && p.lng != null;

type ListPlace = {
  id: string;
  name: string;
  address: string | null;
  city_id: string;
  city_name: string;
  category: string;
  status: string;
  lat: number | null;
  lng: number | null;
  cover_path: string | null;
  must_see?: boolean | null;
  ticket_needed?: boolean | null;
  ticket_booked?: boolean | null;
};

/** The extra filters, counted against the list as the other filters leave it, so each number says what the chip would show. */
export type MoreFilterCounts = { notInItinerary: number; missingPin: number; missingCover: number; ticketsToBook: number; mustSee: number };

export function filterPlaceList<T extends ListPlace>(places: T[], f: PlaceListFilters, ctx: { cities: CityRef[]; scheduled: Set<string> }): T[] {
  const countryOf = new Map(ctx.cities.map((c) => [c.id, c.trip_country_id]));
  return places.filter(
    (p) =>
      (f.country === "all" || countryOf.get(p.city_id) === f.country) &&
      (f.city === "all" || p.city_id === f.city) &&
      (f.category === "all" || p.category === f.category) &&
      (f.status === "all" || p.status === f.status) &&
      (!f.notInItinerary || !ctx.scheduled.has(p.id)) &&
      (!f.missingPin || !hasPin(p)) &&
      (!f.missingCover || !p.cover_path) &&
      (!f.ticketsToBook || Boolean(p.ticket_needed && !p.ticket_booked)) &&
      (!f.mustSee || Boolean(p.must_see)) &&
      (matchesName(p.name, f.query) || matchesName(p.address ?? "", f.query) || matchesName(p.city_name, f.query)),
  );
}

export function moreFilterCounts<T extends ListPlace>(places: T[], f: PlaceListFilters, ctx: { cities: CityRef[]; scheduled: Set<string> }): MoreFilterCounts {
  const base = filterPlaceList(places, { ...f, notInItinerary: false, missingPin: false, missingCover: false, ticketsToBook: false, mustSee: false }, ctx);
  return {
    notInItinerary: base.filter((p) => !ctx.scheduled.has(p.id)).length,
    missingPin: base.filter((p) => !hasPin(p)).length,
    missingCover: base.filter((p) => !p.cover_path).length,
    ticketsToBook: base.filter((p) => p.ticket_needed && !p.ticket_booked).length,
    mustSee: base.filter((p) => p.must_see).length,
  };
}

/** How a place goes into a day: food stays food, a bed stays a bed, the rest is something to do. */
export function stopTypeForPlace(category: string): StopType {
  if (category === "food" || category === "cafe") return "food";
  if (category === "stay") return "stay";
  if (category === "transport") return "transport";
  return "activity";
}

/** "09:30–11:00", "09:30" or nothing. */
export function stopTimeLabel(start: string | null, end: string | null) {
  const s = start?.slice(0, 5);
  const e = end?.slice(0, 5);
  if (s && e) return `${s}–${e}`;
  return s ?? (e ? tr("places.until", { time: e }) : "");
}

/** Directions to a pinned place, in whatever maps app the device hands the link to. */
export function directionsUrl(p: { lat: number; lng: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}

/** The day a place most likely belongs on: the next one in its own city, then any in its city, then the next one at all. */
export function suggestedDay<T extends { city_id: string | null; date: string | null }>(days: T[], cityId: string, today = todayIso()): T | null {
  const inCity = days.filter((d) => d.city_id === cityId);
  const upcoming = (list: T[]) => list.find((d) => d.date && d.date >= today);
  return upcoming(inCity) ?? inCity[0] ?? upcoming(days) ?? days[0] ?? null;
}

export type PlaceGroup<P, C> = {
  country: C;
  places: P[];
  /** The country's cities that hold some of these places, in route order, with how many each holds. */
  cities: { id: string; name: string; count: number }[];
};

/** Places under their countries, in route order. Countries with nothing left after the filters are left out. */
export function groupPlacesByCountry<P extends { city_id: string }, C extends { id: string }>(places: P[], countries: C[], cities: { id: string; name: string; trip_country_id: string }[]): PlaceGroup<P, C>[] {
  const cityById = new Map(cities.map((c) => [c.id, c]));
  return countries.flatMap((country) => {
    const own = places.filter((p) => cityById.get(p.city_id)?.trip_country_id === country.id);
    if (!own.length) return [];
    const counts = new Map<string, number>();
    for (const p of own) counts.set(p.city_id, (counts.get(p.city_id) ?? 0) + 1);
    const inCountry = cities.filter((c) => counts.has(c.id)).map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id)! }));
    return [{ country, places: own, cities: inCountry }];
  });
}

/** "10:00" plus 90 minutes is "11:30". A stop that would run past midnight ends at 23:59. */
export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = (h ?? 0) * 60 + (m ?? 0) + minutes;
  if (total >= 24 * 60) return "23:59";
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Category chips, selection and bulk actions                          */
/* ------------------------------------------------------------------ */

/** Categories that are left out of the chips while nothing is in them. */
export const HIDE_WHEN_EMPTY = ["stay", "transport"] as const satisfies readonly PlaceCategory[];

/** How many places each category holds in the current scope: every filter except the category itself. */
export function categoryCounts<T extends ListPlace>(places: T[], f: PlaceListFilters, ctx: { cities: CityRef[]; scheduled: Set<string> }): Record<PlaceCategory, number> {
  const base = filterPlaceList(places, { ...f, category: "all" }, ctx);
  const out = Object.fromEntries(PLACE_CATEGORIES.map((c) => [c, 0])) as Record<PlaceCategory, number>;
  for (const p of base) if (p.category in out) out[p.category as PlaceCategory]++;
  return out;
}

/** The chips to show: every category in the one fixed order. Stay and Transport go while empty, unless chosen. */
export function chipCategories(counts: Record<PlaceCategory, number>, selected: PlaceCategory | "all"): PlaceCategory[] {
  return PLACE_CATEGORIES.filter((c) => !(HIDE_WHEN_EMPTY as readonly string[]).includes(c) || counts[c] > 0 || selected === c);
}

/** Shift-click: every id between the anchor and the target in list order, both included. */
export function selectionRange(order: string[], anchor: string | null, target: string): string[] {
  const to = order.indexOf(target);
  const from = anchor ? order.indexOf(anchor) : -1;
  if (to < 0) return [];
  if (from < 0) return [target];
  const [a, b] = from <= to ? [from, to] : [to, from];
  return order.slice(a, b + 1);
}

export function toggleId(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

type DayRef = { id: string; trip_country_id: string; city_id: string | null };
type PlaceCity = { id: string; city_id: string };

/** A day suits a place when it is a day in the place's city (a day with no city counts in a country with one city). */
export function dayFitsPlace(day: DayRef, place: PlaceCity, cities: { id: string; trip_country_id: string }[]): boolean {
  if (day.city_id) return day.city_id === place.city_id;
  const own = cities.find((c) => c.id === place.city_id);
  return Boolean(own && own.trip_country_id === day.trip_country_id && cities.filter((c) => c.trip_country_id === day.trip_country_id).length === 1);
}

/** The days a place can go on. */
export function daysForPlace<D extends DayRef>(days: D[], place: PlaceCity, cities: { id: string; trip_country_id: string }[]): D[] {
  return days.filter((d) => dayFitsPlace(d, place, cities));
}

/** Bulk Add to day: the places that fit the chosen day, and those from other cities that are skipped. */
export function splitForDay<P extends PlaceCity>(places: P[], day: DayRef, cities: { id: string; trip_country_id: string }[]): { fit: P[]; skipped: P[] } {
  const fit: P[] = [];
  const skipped: P[] = [];
  for (const p of places) (dayFitsPlace(day, p, cities) ? fit : skipped).push(p);
  return { fit, skipped };
}

/** Group pagination: the first `limit` of a long list, and how many are left. */
export function pageOf<T>(list: T[], shown: number): { items: T[]; left: number } {
  return { items: list.slice(0, shown), left: Math.max(0, list.length - shown) };
}
export const PAGE_SIZE = 60;

/** Must-see places first when asked; otherwise the order given. Stable, so the rest keep their order. */
export function sortPlaces<T extends { must_see?: boolean | null }>(places: T[], sort: PlaceSort): T[] {
  if (sort !== "must") return places;
  return [...places.filter((p) => p.must_see), ...places.filter((p) => !p.must_see)];
}
