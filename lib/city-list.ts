/**
 * What the Cities list shows on each card and in each country header, worked out from the rows the page
 * loads: the stay, the budget, the next way on, and the mini route. Pure: server, browser and tests.
 */
import { buildStops } from "@/lib/route";
import { cityLegs } from "@/lib/city-legs";
import { cityBudget, cityStays } from "@/lib/city-page";
import { homeOf, tripLegs } from "@/lib/trip-route";
import type { CountryVM } from "@/lib/data";
import type { Booking, City, Expense, ItineraryDay, ItineraryItem } from "@/lib/types";

export type CityCardInfo = {
  /** Name of the first booked stay, or null for "No stay booked". */
  hotel: string | null;
  /** Estimated budget; `spent` is true when it is the actual amount spent instead. */
  budget: { amount: number; spent: boolean } | null;
  /** The way on to the next stop (home after the last city). */
  next: { mode: string | null; to: string; booked: boolean; toHome: boolean } | null;
};

type Home = Parameters<typeof homeOf>[0];

export function cityCardInfo({
  trips,
  countries,
  cities,
  days,
  items,
  bookings,
  expenses,
  settings,
}: {
  trips: { id: string }[];
  countries: CountryVM[];
  cities: City[];
  days: ItineraryDay[];
  items: ItineraryItem[];
  bookings: Booking[];
  expenses: Expense[];
  settings: Home;
}): Record<string, CityCardInfo> {
  const out: Record<string, CityCardInfo> = {};
  for (const t of trips) {
    const tripCountries = countries.filter((c) => c.trip_id === t.id);
    if (!tripCountries.length) continue;
    const ids = new Set(tripCountries.map((c) => c.id));
    const tripCities = cities.filter((c) => ids.has(c.trip_country_id));
    const tripBookings = bookings.filter((b) => b.trip_id === t.id);
    const stops = buildStops(tripCountries, tripCities);
    const legs = tripLegs({ countries: tripCountries, cities: tripCities, days: days.filter((d) => ids.has(d.trip_country_id)), items, bookings: tripBookings, home: homeOf(settings) });
    for (const city of tripCities) {
      const { departure } = cityLegs({ cityId: city.id, tripId: t.id, tripCountryId: city.trip_country_id, stops, legs, cities: tripCities, countries: tripCountries, bookings: tripBookings });
      const budget = cityBudget(expenses, city.id, null);
      out[city.id] = {
        hotel: cityStays(tripBookings, city)[0]?.title ?? null,
        budget: budget.spent > 0 ? { amount: budget.spent, spent: true } : budget.estimated > 0 ? { amount: budget.estimated, spent: false } : null,
        next: departure ? { mode: departure.mode, to: departure.to, booked: departure.booking === "booked", toHome: departure.toHome } : null,
      };
    }
  }
  return out;
}

/** "Moscow → St. Petersburg → Kazan", or "Moscow → St. Petersburg → Kazan +2" when there are more than `max`. */
export function miniRoute(names: string[], max = 3): { text: string; more: number } {
  const shown = names.slice(0, max);
  return { text: shown.join(" → "), more: Math.max(0, names.length - shown.length) };
}

/** Counts per status for the chips, over the cities in the current country and search scope. */
export function statusCounts<T extends { display: string }>(cities: T[], statuses: readonly string[]): Record<string, number> {
  const out: Record<string, number> = { all: cities.length };
  for (const s of statuses) out[s] = cities.filter((c) => c.display === s).length;
  return out;
}

/** First arrival to last departure over some cities (the stop's own range for the group header). */
export function cityRange(cities: { arrive_date: string | null; depart_date: string | null }[]): { start: string | null; end: string | null } {
  const starts = cities.map((c) => c.arrive_date).filter((d): d is string => Boolean(d)).sort();
  const ends = cities.map((c) => c.depart_date).filter((d): d is string => Boolean(d)).sort();
  return { start: starts[0] ?? null, end: ends.at(-1) ?? null };
}
