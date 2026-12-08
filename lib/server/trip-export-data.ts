import "server-only";
import { countryAnchor, countryFlag, countryName } from "@/lib/countries";
import { byNumber, selectInBatches } from "@/lib/in-batches";
import { tzForCoords } from "@/lib/server/tz-lookup";
import type { createClient } from "@/lib/supabase/server";
import type { Booking, City, ItineraryDay, ItineraryItem, Trip, TripCountry } from "@/lib/types";
import { buildStops } from "@/lib/route";

type Db = Awaited<ReturnType<typeof createClient>>;

const need = <T>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

/** Everything the printable plan and the calendar file need for one of my trips, or null. */
export async function loadTripExport(supabase: Db, tripId: string) {
  const { data: trip } = await supabase.from("trips").select("*").eq("id", tripId).maybeSingle();
  if (!trip) return null;
  const countries = need(await supabase.from("trip_countries").select("*").eq("trip_id", trip.id).order("order_index")) as TripCountry[];
  const ids = countries.map((c) => c.id);
  const [cities, days, bookings, expenses] = await Promise.all([
    selectInBatches<City>(ids, (c) => supabase.from("cities").select("*").in("trip_country_id", c).order("order_index"), byNumber((x) => x.order_index)).then(need),
    selectInBatches<ItineraryDay>(ids, (c) => supabase.from("itinerary_days").select("*").in("trip_country_id", c).order("day_number"), byNumber((x) => x.day_number)).then(need),
    supabase.from("bookings").select("*").eq("trip_id", trip.id).order("start_at").then(need) as Promise<Booking[]>,
    supabase.from("expenses").select("category, amount_base, kind").eq("trip_id", trip.id).then(need),
  ]);
  const items = need(await selectInBatches<ItineraryItem>(days.map((d) => d.id), (c) => supabase.from("itinerary_items").select("*").in("day_id", c).order("order_index"), byNumber((x) => x.order_index)));

  // Route stops with the time zone of each: the city's own, else the one at its coordinates or the capital.
  const named = countries.map((c) => {
    const code = c.country_code.trim();
    const anchor = countryAnchor(code);
    return { ...c, code, name: countryName(code), flag: countryFlag(code), tz: anchor ? tzForCoords(anchor[0], anchor[1]) : null, lat: anchor?.[0] ?? null, lng: anchor?.[1] ?? null };
  });
  const zoned = cities.map((c) => ({ ...c, timezone: c.timezone ?? (c.lat != null && c.lng != null ? tzForCoords(c.lat, c.lng) : null) }));
  const countryNames = new Map(named.map((c) => [c.id, c.name]));
  const stops = buildStops(named, zoned).map((s) => ({ ...s, country: countryNames.get(s.tripCountryId) ?? "", cityId: s.kind === "city" ? s.id : null }));

  return { trip: trip as Trip, countries: named, cities: zoned, days, items, bookings, expenses, stops };
}
