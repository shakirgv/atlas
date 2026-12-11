/**
 * The one rule for how long a stay is, everywhere in the app.
 *
 *  - nights = depart date - arrive date
 *  - days   = nights + 1: the calendar days you are present, travel days included
 *  - a travel day is a date that belongs to two consecutive stops (leave one city, arrive in the next)
 *
 * A trip or a country is never measured by adding its cities up, because every travel day would count
 * twice: its length is its last date - its first date + 1 (see `spanDays`). Pure: server, browser, tests.
 */
import { tr } from "@/lib/i18n";

const DAY_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const valid = (iso: string | null | undefined): iso is string => Boolean(iso) && Number.isFinite(utc(iso!));

/** Nights between two dates (10 to 14 Feb is 4). Null when one is missing or they are backwards. */
export function stayNights(arrive: string | null | undefined, depart: string | null | undefined): number | null {
  if (!valid(arrive) || !valid(depart)) return null;
  const n = Math.round((utc(depart) - utc(arrive)) / DAY_MS);
  return n >= 0 ? n : null;
}

/** Calendar days present: nights + 1 (10 to 14 Feb is 5). Null without both dates. */
export function stayDays(arrive: string | null | undefined, depart: string | null | undefined): number | null {
  const nights = stayNights(arrive, depart);
  return nights === null ? null : nights + 1;
}

/** "5 days · 4 nights": the full form, for a page or a card. Empty without both dates. */
export function daysNightsText(arrive: string | null | undefined, depart: string | null | undefined): string {
  const days = stayDays(arrive, depart);
  return days === null ? "" : tr("units.dayAndNights", { days: tr("units.days", { count: days }), nights: tr("units.nights", { count: days - 1 }) });
}

/** "4 nights": the compact form. Empty without both dates. */
export function nightsText(arrive: string | null | undefined, depart: string | null | undefined): string {
  const nights = stayNights(arrive, depart);
  return nights === null ? "" : tr("units.nights", { count: nights });
}

/** A trip's or a country's length: its first date to its last, both counted. Never a sum of its cities. */
export function spanDays(start: string | null | undefined, end: string | null | undefined): number {
  return stayDays(start, end) ?? 0;
}

export type StayStop = { id: string; name: string; arrive: string | null; depart: string | null };

export type TravelDay = { date: string; from: StayStop; to: StayStop };

/**
 * The travel days along an ordered route: each date where one stop ends and the next begins. A stop
 * that is missing a date has none. Keyed by date.
 */
export function travelDays(stops: StayStop[]): Map<string, TravelDay> {
  const out = new Map<string, TravelDay>();
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]!;
    const to = stops[i]!;
    if (valid(from.depart) && valid(to.arrive) && from.depart.slice(0, 10) === to.arrive.slice(0, 10) && from.id !== to.id) {
      const date = from.depart.slice(0, 10);
      if (!out.has(date)) out.set(date, { date, from, to });
    }
  }
  return out;
}

/** The travel day on a date that touches this stop, with the other city's name; null for an ordinary day. */
export function travelDayFor(stopId: string, date: string | null | undefined, days: Map<string, TravelDay>): { other: string; direction: "leaving" | "arriving" } | null {
  if (!date) return null;
  const t = days.get(date.slice(0, 10));
  if (!t) return null;
  if (t.from.id === stopId) return { other: t.to.name, direction: "leaving" };
  if (t.to.id === stopId) return { other: t.from.name, direction: "arriving" };
  return null;
}

/** "Moscow → St. Petersburg", the label of a travel-day chip. */
export const travelDayLabel = (t: Pick<TravelDay, "from" | "to">) => `${t.from.name} → ${t.to.name}`;

/** Distinct calendar days covered by any of these ranges. Overlapping days count once. */
export function distinctDays(ranges: { start: string | null | undefined; end: string | null | undefined }[]): number {
  const seen = new Set<number>();
  for (const r of ranges) {
    if (!valid(r.start) || !valid(r.end)) continue;
    const a = utc(r.start);
    const b = utc(r.end);
    for (let t = a; t <= b && seen.size < 100_000; t += DAY_MS) seen.add(t);
  }
  return seen.size;
}

/** The dates of a stay, first to last. */
export function stayDates(arrive: string | null | undefined, depart: string | null | undefined): string[] {
  if (!valid(arrive) || !valid(depart) || utc(depart) < utc(arrive)) return [];
  const out: string[] = [];
  for (let t = utc(arrive); t <= utc(depart) && out.length < 4000; t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export type StopOnDate = { countryId: string; cityId: string | null };
export type PlaceOnDate = {
  /** Where an expense on this date most likely belongs: on a travel day, the place you arrive in. */
  best: StopOnDate | null;
  /** Every place the date belongs to: two on a travel day (leaving, then arriving). */
  options: StopOnDate[];
  /** Day N of the trip, counting its first day as 1. Null outside the trip. */
  day: number | null;
};

type DatedCountry = { id: string; trip_id: string; arrive_date: string | null; depart_date: string | null; order_index?: number };
type DatedCity = { id: string; trip_country_id: string; arrive_date?: string | null; depart_date?: string | null };

const within = (date: string, a: string | null | undefined, d: string | null | undefined) => valid(a) && valid(d) && date >= a!.slice(0, 10) && date <= d!.slice(0, 10);

/**
 * The city (and country) a date falls in, for one trip: the city stays first, the country stays when no
 * city has dates. "Day 3 · Moscow" and the expense form's automatic country and city come from here.
 */
export function placeOnDate(date: string | null | undefined, tripId: string | null | undefined, countries: DatedCountry[], cities: DatedCity[]): PlaceOnDate {
  if (!valid(date) || !tripId) return { best: null, options: [], day: null };
  const own = countries.filter((c) => c.trip_id === tripId);
  const ids = new Set(own.map((c) => c.id));
  const starts = own.map((c) => c.arrive_date).filter(valid).sort();
  const start = starts[0] ?? null;
  const end = own.map((c) => c.depart_date).filter(valid).sort().at(-1) ?? null;
  const day = start && date! >= start && (!end || date! <= end) ? Math.round((utc(date!) - utc(start)) / DAY_MS) + 1 : null;
  const byArrival = (a: { arrive_date?: string | null }, b: { arrive_date?: string | null }) => (a.arrive_date ?? "").localeCompare(b.arrive_date ?? "", "en");
  const inCities = cities.filter((c) => ids.has(c.trip_country_id) && within(date!, c.arrive_date, c.depart_date)).sort(byArrival);
  let options: StopOnDate[] = inCities.map((c) => ({ countryId: c.trip_country_id, cityId: c.id }));
  if (!options.length) options = own.filter((c) => within(date!, c.arrive_date, c.depart_date)).sort(byArrival).map((c) => ({ countryId: c.id, cityId: null }));
  return { best: options[options.length - 1] ?? null, options, day };
}
