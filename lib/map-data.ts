import { tr } from "@/lib/i18n";
import "server-only";
import { autoGeoStatus } from "@/lib/status";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Scope } from "@/lib/scope";
import { countryAnchor, countryFlag, getCountry } from "@/lib/countries";
import { buildStops } from "@/lib/route";
import { countryStates, isDreamTrip } from "@/lib/map-status";
import { routeFromLegs, statusEntries, type MapTrip } from "@/lib/map-trips";
import { buildTripLegs, type LegHome } from "@/lib/trip-legs";
import type { TimelineBooking, TimelineStop } from "@/lib/timeline";
import type { City, ItineraryDay, TripCountry } from "@/lib/types";
import type { MapCity } from "@/components/map/world-map";

/**
 * Everything the maps draw, for every trip: countries, the city-level route with its legs (home and back),
 * and cities. Country statuses run through lib/map-status.ts, so dream trips paint as Dream everywhere.
 *
 * `states`, `routes` and `cities` are the Dashboard's view: statuses from every trip, routes and cities from
 * the active scope, leaving dream trips out unless that dream is the trip in focus.
 */
export async function loadMapData(supabase: ServerSupabase, scope: Scope) {
  const [tcRes, cityRes, dayRes, itemRes, bookingRes] = await Promise.all([
    supabase.from("trip_countries").select("*").order("order_index"),
    supabase.from("cities").select("*").order("order_index"),
    supabase.from("itinerary_days").select("id, date, city_id, trip_country_id"),
    supabase.from("itinerary_items").select("id, day_id, title, type, start_time, done, order_index"),
    supabase.from("bookings").select("id, trip_id, type, title, from_label, to_label, start_at, end_at, confirmation_no, status, city_id"),
  ]);
  // Statuses follow the dates, as on every other page (lib/status.ts autoGeoStatus).
  const all = ((tcRes.data ?? []) as TripCountry[]).map((c) => ({ ...c, status: autoGeoStatus(c.status, c.arrive_date, c.depart_date) }));
  const cityRows = (cityRes.data ?? []) as City[];
  // The legs are extra detail: if any of these fail, the route still draws from the planned modes.
  const days = (dayRes.data ?? []) as Pick<ItineraryDay, "id" | "date" | "city_id" | "trip_country_id">[];
  const items = (itemRes.data ?? []) as TimelineStop[];
  const bookings = (bookingRes.data ?? []) as (TimelineBooking & { trip_id: string })[];
  const cityName = (id: string | null) => cityRows.find((c) => c.id === id)?.name ?? null;

  const st = scope.settings;
  const home: LegHome | null = st?.home_lat != null && st?.home_lng != null ? { name: st.home_city ?? tr("nav.home"), lat: st.home_lat, lng: st.home_lng } : null;

  const trips: MapTrip[] = scope.trips.map((t) => {
    const own = all.filter((c) => c.trip_id === t.id);
    const ids = new Set(own.map((c) => c.id));
    const cities = cityRows.filter((c) => ids.has(c.trip_country_id));
    const tcs = own
      .filter((c) => getCountry(c.country_code))
      .map((c) => {
        const info = getCountry(c.country_code)!;
        const [lat, lng] = countryAnchor(info.cca2) ?? info.latlng ?? [0, 0];
        return { ...c, code: info.cca2, name: info.name, lat, lng };
      });
    const stops = buildStops(tcs, cities).map((s) => ({ key: s.key, name: s.name, lat: s.lat, lng: s.lng, tripCountryId: s.tripCountryId, countryCode: s.countryCode, arrive: s.arrive, depart: s.depart, transport: s.transport }));
    const ownDays = days.filter((d) => ids.has(d.trip_country_id));
    const dayIds = new Set(ownDays.map((d) => d.id));
    const legs = buildTripLegs({ stops, home, days: ownDays, items: items.filter((i) => dayIds.has(i.day_id)), bookings: bookings.filter((b) => b.trip_id === t.id), cityName });
    const mapCities: MapCity[] = cities.filter((c) => c.lat != null && c.lng != null).map((c) => ({ id: c.id, name: c.name, lat: c.lat!, lng: c.lng! }));
    return {
      id: t.id,
      title: t.title,
      status: t.status,
      dream: isDreamTrip(t),
      start: t.start_date,
      end: t.end_date,
      countries: own.map((c) => {
        const code = c.country_code.trim();
        return { id: c.id, code, name: getCountry(code)?.name ?? code, flag: countryFlag(code), status: c.status, arrive: c.arrive_date, depart: c.depart_date, transport: c.transport_mode, cities: cities.filter((x) => x.trip_country_id === c.id).length };
      }),
      route: routeFromLegs(legs),
      cities: mapCities,
      legs,
    };
  });

  const dreamTrips = new Set(trips.filter((t) => t.dream).map((t) => t.id));
  const states = countryStates(statusEntries(trips), { dreamTrips, tripTitles: new Map(trips.map((t) => [t.id, t.title])), prefer: new Set(scope.tripIds) });
  // Only entries in the active scope are "in trip" for click navigation.
  const inScopeIds = Object.fromEntries(all.filter((t) => scope.tripIds.includes(t.trip_id)).map((t) => [t.country_code.trim(), t.id])) as Record<string, string>;
  const shown = trips.filter((t) => scope.tripIds.includes(t.id) && (!t.dream || t.id === scope.activeTrip?.id));

  return {
    trips,
    states,
    routes: shown.map((t) => t.route).filter((r) => r.length > 0),
    cities: shown.flatMap((t) => t.cities),
    inScopeIds,
  };
}
