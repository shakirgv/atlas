import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { coverAttribution, loadGraph } from "@/lib/data";
import { placeLinks } from "@/lib/place-duplicates";
import { buildStops, previousStop } from "@/lib/route";
import { loadPhotoPins } from "@/lib/server/photo-pins";
import { homeStop } from "@/lib/server/route-data";
import { getRates } from "@/lib/fx";
import { destinationCurrency } from "@/lib/good-to-know";
import { HOME_CITY } from "@/lib/next-destination";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { cityLegs } from "@/lib/city-legs";
import { cityBudget, cityStays } from "@/lib/city-page";
import { readCityInfo, readTransferNotes } from "@/lib/city-info";
import { travelDays } from "@/lib/stay";
import { effectiveTripStatus } from "@/lib/trip-status";
import { todayIso } from "@/lib/dates";
import { CityDetail } from "@/components/cities/city-detail";
import { InspirationStrip } from "@/components/inspiration/inspiration-strip";
import { loadInspiration } from "@/lib/server/inspiration";
import { SectionTitle } from "@/components/common/page-header";
import { EventsSection } from "@/components/events/events-section";
import { loadCountryDishes } from "@/lib/server/food";
import { aiFeatureOn } from "@/lib/server/ai-on";
import { ToTryHere } from "@/components/food/must-try";

export const metadata: Metadata = { get title() { return tr("common.city"); } };

export default async function CityPage({ params }: PageProps<"/cities/[id]">) {
  const tx = await getTranslations();
  const { id } = await params;
  const { supabase, scope } = await getScope();
  const { data: row } = await supabase.from("cities").select("trip_country_id, trip_countries(trip_id)").eq("id", id).maybeSingle();
  const tripId = (row?.trip_countries as unknown as { trip_id: string } | null)?.trip_id;
  if (!row || !tripId) notFound();
  const g = await loadGraph(supabase, scope.trips, [tripId], { days: true, places: true, memories: true, bookings: true, expenses: true });
  const city = g.cities.find((c) => c.id === id);
  if (!city) notFound();
  const country = g.countries.find((c) => c.id === city.trip_country_id);
  const tripCountries = g.countries.filter((c) => c.trip_id === tripId);
  const tripCityRows = g.cities.filter((c) => tripCountries.some((tc) => tc.id === c.trip_country_id));
  const countryDays = g.days.filter((d) => d.trip_country_id === city.trip_country_id);
  const dayIds = new Set(countryDays.map((d) => d.id));
  const stops = buildStops(g.countries, g.cities);
  const tripStops = stops.filter((s) => tripCountries.some((tc) => tc.id === s.tripCountryId));
  const legs = tripLegs({ countries: tripCountries, cities: tripCityRows, days: g.days, items: g.items, bookings: g.bookings, home: homeOf(scope.settings) });
  const { arrival, departure } = cityLegs({
    cityId: id,
    tripId,
    tripCountryId: city.trip_country_id,
    stops: tripStops,
    legs,
    cities: tripCityRows,
    countries: tripCountries,
    bookings: g.bookings,
  });
  const trip = scope.trips.find((t) => t.id === tripId);
  const localCode = country ? destinationCurrency(country.code) : null;
  const today = todayIso();
  const tripStatus = trip ? effectiveTripStatus(trip, today) : "planning";
  // "To try here" during a trip (and while it's being planned); never after it, never for a dream trip.
  const foodOn = (tripStatus === "ongoing" || tripStatus === "planning") && Boolean(city.country_code);
  const [{ pins }, attribution, rates, insp, food, aiOn] = await Promise.all([
    loadPhotoPins(supabase, g),
    coverAttribution(supabase, city.cover_path),
    getRates(scope.baseCurrency),
    // Before 031_inspiration_events.sql (or on any error) the section just stays hidden.
    loadInspiration(supabase, { cityId: id }).catch(() => null),
    foodOn ? loadCountryDishes(supabase, city.country_code).catch(() => null) : Promise.resolve(null),
    foodOn ? aiFeatureOn(supabase, "suggestions") : Promise.resolve(false),
  ]);
  const rate = localCode && localCode !== scope.baseCurrency ? (rates?.rates[localCode] ?? null) : null;
  const home = homeStop(scope.settings);
  const raw = city as unknown as { budget_cap?: number | null; local_info?: unknown; transfer_notes?: unknown };
  const stay = { arrive: city.arrive_date ?? country?.arrive_date ?? null, depart: city.depart_date ?? country?.depart_date ?? null };
  const tripBookings = g.bookings.filter((b) => b.trip_id === tripId);
  return (
    <CityDetail
      city={city}
      pins={pins.filter((p) => p.cityId === id)}
      stay={stay}
      attribution={attribution}
      places={g.places.filter((p) => p.city_id === id)}
      countryDays={countryDays}
      items={g.items.filter((i) => dayIds.has(i.day_id))}
      memories={g.memories.filter((m) => m.city_id === id)}
      // Across the whole trip: a stop on a day in another city still hangs off this city's place.
      placeLinks={placeLinks(g.items, g.memories)}
      previousStop={previousStop(stops, id)?.name ?? null}
      isFirstStop={stops[0]?.id === id}
      tripId={tripId}
      tripStatus={tripStatus}
      travel={[...travelDays(tripStops.map((s) => ({ id: s.id, name: s.name, arrive: s.arrive, depart: s.depart }))).values()]}
      stays={cityStays(tripBookings, city)}
      bookings={tripBookings}
      arrival={arrival}
      departure={departure}
      budget={cityBudget(g.expenses, id, raw.budget_cap ?? null)}
      baseCurrency={scope.baseCurrency}
      fx={rate ? { rate, code: localCode! } : null}
      localInfo={readCityInfo(raw.local_info)}
      transfers={readTransferNotes(raw.transfer_notes)}
      home={{ tz: home?.tz ?? HOME_CITY.tz, name: home?.name ?? HOME_CITY.name }}
      events={
        insp && !insp.missing ? (
          <section aria-labelledby="events-title">
            <SectionTitle>
              <span id="events-title">{tx("nav.events")}</span>
            </SectionTitle>
            <EventsSection supabase={supabase} userId={scope.userId} tripIds={[tripId]} cityId={id} />
          </section>
        ) : null
      }
      food={
        food && !food.missing ? (
          <ToTryHere
            countryCode={city.country_code}
            cityId={id}
            cityName={city.name}
            dishes={food.dishes}
            photos={food.photos}
            aiOn={aiOn}
            day={stay.arrive && stay.depart && today >= stay.arrive && today <= stay.depart ? today : stay.depart && stay.depart < today ? stay.arrive : null}
          />
        ) : null
      }
      inspiration={insp && !insp.missing ? <InspirationStrip items={insp.items} suggestions={insp.suggestions} filter={{ city: id }} /> : null}
      editContext={{
        parent: { arrive: country?.arrive_date ?? null, depart: country?.depart_date ?? null },
        others: tripCityRows.filter((c) => c.trip_country_id === city.trip_country_id && c.id !== id).map((c) => ({ id: c.id, name: c.name, arrive_date: c.arrive_date, depart_date: c.depart_date })),
        baseCurrency: scope.baseCurrency,
        booking: (arrival?.bookingId && g.bookings.find((b) => b.id === arrival.bookingId)) || null,
      }}
    />
  );
}
