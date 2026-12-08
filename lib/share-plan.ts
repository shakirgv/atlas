/**
 * What the public plan page (/share/[token]) holds. Built field by field, so a column added to a table
 * later can't reach it by accident. There is no field here for budget, costs, bookings, confirmation
 * codes, documents, notes, memories, home or how to get anywhere.
 */
import { countryFlag, countryName } from "@/lib/countries";
import { daysBetween, fmtDate, fmtRange } from "@/lib/dates";
import { roundCoord } from "@/lib/geo";

export type PlanStop = { time: string | null; title: string };
export type PlanDay = { title: string; date: string | null; city: string | null; stops: PlanStop[] };
export type PlanCountry = {
  name: string;
  flag: string;
  dates: string | null;
  days: number;
  cities: { name: string; dates: string | null }[];
  itinerary: PlanDay[];
};
export type PlanView = {
  title: string;
  description: string | null;
  dates: string | null;
  days: number;
  countries: PlanCountry[];
  /** City-level points of the route, rounded to about 11 km. */
  points: { lat: number; lng: number }[];
};

type Input = {
  trip: { title: string; description: string | null; start_date: string | null; end_date: string | null };
  countries: { id: string; country_code: string; order_index: number; arrive_date: string | null; depart_date: string | null }[];
  cities: { id: string; trip_country_id: string; name: string; order_index: number; lat: number | null; lng: number | null; arrive_date: string | null; depart_date: string | null }[];
  days: { id: string; trip_country_id: string; city_id: string | null; day_number: number; date: string | null; title: string | null }[];
  items: { day_id: string; title: string; start_time: string | null; order_index: number }[];
  /** Used only to blank them out of anything typed by hand. Never part of the result. */
  secrets: (string | null | undefined)[];
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Blanks every secret out of a text, however it was cased or spaced. */
export function redactor(secrets: (string | null | undefined)[]) {
  const patterns = [...new Set(secrets.map((s) => (s ?? "").replace(/[\s-]/g, "")).filter((s) => s.length >= 4))]
    .sort((a, b) => b.length - a.length)
    .map((s) => new RegExp([...s].map(escape).join("[\\s-]*"), "gi"));
  return (text: string) => patterns.reduce((t, p) => t.replace(p, "•••"), text);
}

const range = (from: string | null, to: string | null) => (from || to ? fmtRange(from, to) : null);

export function buildPlanView({ trip, countries, cities, days, items, secrets }: Input): PlanView {
  const clean = redactor(secrets);
  const group = <T>(rows: T[], key: (row: T) => string) => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const list = map.get(key(row));
      if (list) list.push(row);
      else map.set(key(row), [row]);
    }
    return (id: string) => map.get(id) ?? [];
  };
  const citiesOf = group(cities, (c) => c.trip_country_id);
  const daysOf = group(days, (d) => d.trip_country_id);
  const itemsOf = group(items, (i) => i.day_id);
  const cityName = new Map(cities.map((c) => [c.id, c.name]));
  const ordered = [...countries].sort((a, b) => a.order_index - b.order_index);
  const points: PlanView["points"] = [];

  const list: PlanCountry[] = ordered.map((c) => {
    const code = c.country_code.trim();
    const own = [...citiesOf(c.id)].sort((a, b) => a.order_index - b.order_index);
    for (const city of own) if (city.lat != null && city.lng != null) points.push({ lat: roundCoord(city.lat), lng: roundCoord(city.lng) });
    return {
      name: countryName(code),
      flag: countryFlag(code),
      dates: range(c.arrive_date, c.depart_date),
      days: daysBetween(c.arrive_date, c.depart_date),
      cities: own.map((x) => ({ name: clean(x.name), dates: range(x.arrive_date, x.depart_date) })),
      itinerary: [...daysOf(c.id)]
        .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.day_number - b.day_number)
        .map((d) => ({
          title: clean(d.title ?? `Day ${d.day_number}`),
          date: d.date ? fmtDate(d.date, "EEE, dd MMM yyyy") : null,
          city: d.city_id && cityName.has(d.city_id) ? clean(cityName.get(d.city_id)!) : null,
          stops: [...itemsOf(d.id)].sort((a, b) => a.order_index - b.order_index).map((i) => ({ time: i.start_time ? i.start_time.slice(0, 5) : null, title: clean(i.title) })),
        })),
    };
  });

  return {
    title: clean(trip.title),
    description: trip.description ? clean(trip.description) : null,
    dates: range(trip.start_date, trip.end_date),
    days: daysBetween(trip.start_date, trip.end_date),
    countries: list,
    points,
  };
}
