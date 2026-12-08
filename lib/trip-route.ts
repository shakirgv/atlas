/**
 * One trip's city-level legs (home → stops → home) from the rows pages already load. Shared by the
 * progress checks, the route list and the exports, so they all agree on what is booked.
 */
import { HOME_CITY } from "@/lib/next-destination";
import { buildStops } from "@/lib/route";
import type { TimelineBooking, TimelineDay, TimelineStop } from "@/lib/timeline";
import { buildTripLegs, type LegHome, type TripLeg } from "@/lib/trip-legs";

export type RouteCountry = {
  id: string;
  code: string;
  name: string;
  order_index: number;
  arrive_date: string | null;
  depart_date: string | null;
  transport_mode?: string | null;
};

export type RouteCity = {
  id: string;
  trip_country_id: string;
  name: string;
  order_index: number;
  lat: number | null;
  lng: number | null;
  arrive_date: string | null;
  depart_date: string | null;
  transport_mode?: string | null;
};

type HomeSettings = { home_city?: string | null; home_lat?: number | null; home_lng?: number | null } | null | undefined;

/** Home from Settings, or Baku when none is saved. */
export function homeOf(settings: HomeSettings): LegHome {
  const own = settings?.home_lat != null && settings?.home_lng != null;
  return {
    name: settings?.home_city || HOME_CITY.name,
    lat: own ? settings!.home_lat! : HOME_CITY.lat,
    lng: own ? settings!.home_lng! : HOME_CITY.lng,
  };
}

export function tripLegs({
  countries,
  cities,
  days,
  items,
  bookings,
  home,
}: {
  countries: RouteCountry[];
  cities: RouteCity[];
  days: (TimelineDay & { trip_country_id?: string })[];
  items: TimelineStop[];
  bookings: TimelineBooking[];
  home: LegHome;
}): TripLeg[] {
  const stops = buildStops(countries, cities).map((s) => ({ key: s.key, name: s.name, lat: s.lat, lng: s.lng, tripCountryId: s.tripCountryId, countryCode: s.countryCode, arrive: s.arrive, depart: s.depart, transport: s.transport }));
  // Only a day that has stops can match a booking to one, which keeps a trip of thousands of days quick.
  const used = new Set(items.map((i) => i.day_id));
  const names = new Map(cities.map((c) => [c.id, c.name]));
  return buildTripLegs({ stops, home, days: days.filter((d) => used.has(d.id)), items, bookings, cityName: (id) => (id ? (names.get(id) ?? null) : null) });
}
