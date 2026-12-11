import { tr } from "@/lib/i18n";
/**
 * Turns the rows of one or many trips into what the Trips screens show. Pure, so the pages, the preview
 * and the tests build the same numbers.
 */
import { tripProgress, type ProgressInput, type TripProgress } from "@/lib/trip-progress";
import { tripLegs, type RouteCity, type RouteCountry } from "@/lib/trip-route";
import type { LegHome } from "@/lib/trip-legs";
import type { TimelineDay, TimelineStop } from "@/lib/timeline";

type Country = RouteCountry & ProgressInput["countries"][number] & { cover_path: string | null };
type City = RouteCity & { cover_path: string | null };
type Day = ProgressInput["days"][number] & TimelineDay;
type Item = TimelineStop;

export type TripRows<C = Country, T = City, D = Day, I = Item, E = ProgressInput["expenses"][number], B = ProgressInput["bookings"][number], P = ProgressInput["packing"][number]> = {
  countries: C[];
  cities: T[];
  days: D[];
  items: I[];
  expenses: E[];
  bookings: B[];
  packing: P[];
};

/** Splits one loaded graph by trip in a single pass over each table. */
export function rowsByTrip<
  C extends { id: string; trip_id: string },
  T extends { trip_country_id: string },
  D extends { id: string; trip_country_id: string },
  I extends { day_id: string },
  E extends { trip_id: string },
  B extends { trip_id: string },
  P extends { trip_id: string },
>(graph: { countries: C[]; cities: T[]; days: D[]; items: I[]; expenses: E[]; bookings: B[]; packing: P[] }) {
  const out = new Map<string, TripRows<C, T, D, I, E, B, P>>();
  const of = (tripId: string) => {
    let rows = out.get(tripId);
    if (!rows) out.set(tripId, (rows = { countries: [], cities: [], days: [], items: [], expenses: [], bookings: [], packing: [] }));
    return rows;
  };
  const tripOfCountry = new Map<string, string>();
  for (const c of graph.countries) {
    tripOfCountry.set(c.id, c.trip_id);
    of(c.trip_id).countries.push(c);
  }
  for (const c of graph.cities) {
    const trip = tripOfCountry.get(c.trip_country_id);
    if (trip) of(trip).cities.push(c);
  }
  const tripOfDay = new Map<string, string>();
  for (const d of graph.days) {
    const trip = tripOfCountry.get(d.trip_country_id);
    if (!trip) continue;
    tripOfDay.set(d.id, trip);
    of(trip).days.push(d);
  }
  for (const i of graph.items) {
    const trip = tripOfDay.get(i.day_id);
    if (trip) of(trip).items.push(i);
  }
  for (const e of graph.expenses) of(e.trip_id).expenses.push(e);
  for (const b of graph.bookings) of(b.trip_id).bookings.push(b);
  for (const p of graph.packing) of(p.trip_id).packing.push(p);
  return of;
}

export function progressFor(
  trip: ProgressInput["trip"],
  rows: TripRows,
  documents: ProgressInput["documents"],
  today: string,
  home: LegHome,
  slotData?: ProgressInput["slotData"],
): TripProgress {
  return tripProgress({
    today,
    trip,
    countries: rows.countries,
    cities: rows.cities,
    days: rows.days,
    expenses: rows.expenses,
    bookings: rows.bookings,
    packing: rows.packing,
    documents,
    legs: tripLegs({ countries: rows.countries, cities: rows.cities, days: rows.days, items: rows.items, bookings: rows.bookings, home }),
    slotData,
  });
}

export type PrepSummary = { percent: number; open: { label: string; detail: string }[] };

export function prepSummary(progress: TripProgress): PrepSummary {
  return {
    percent: progress.percent,
    open: progress.open.map((s) => ({ label: s.label, detail: s.count && s.state === "partial" ? tr("common.countOfTotal", { done: s.count.done, total: s.count.total }) : "" })),
  };
}

/** Countries in route order, then each country's cities in order. */
export function routeOrder<C extends { id: string; order_index: number }, T extends { trip_country_id: string; order_index: number }>(countries: C[], cities: T[]) {
  const sorted = [...countries].sort((a, b) => a.order_index - b.order_index);
  const byCountry = new Map<string, T[]>();
  for (const city of cities) {
    const list = byCountry.get(city.trip_country_id);
    if (list) list.push(city);
    else byCountry.set(city.trip_country_id, [city]);
  }
  for (const list of byCountry.values()) list.sort((a, b) => a.order_index - b.order_index);
  return { countries: sorted, citiesOf: (id: string) => byCountry.get(id) ?? [] };
}

/**
 * The photo that stands for a trip: its own cover, else the first country stop that has one, else the
 * first city. Null leaves the gradient.
 */
export function tripCoverPath(
  trip: { cover_path: string | null },
  countries: { id: string; order_index: number; cover_path: string | null }[],
  cities: { trip_country_id: string; order_index: number; cover_path: string | null }[],
): string | null {
  if (trip.cover_path) return trip.cover_path;
  const order = routeOrder(countries, cities);
  const country = order.countries.find((c) => c.cover_path);
  if (country) return country.cover_path;
  for (const c of order.countries) {
    const city = order.citiesOf(c.id).find((x) => x.cover_path);
    if (city) return city.cover_path;
  }
  return null;
}

/** The trip's total budget, or the sum of the countries' caps when no total is set. */
export const tripBudget = (trip: { total_budget: number | null }, countries: { budget: number | null }[]) =>
  Number(trip.total_budget ?? 0) || countries.reduce((s, c) => s + Number(c.budget ?? 0), 0);
