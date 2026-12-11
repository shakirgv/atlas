import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { isDreamTrip } from "@/lib/map-status";
import { CountriesView } from "@/components/countries/countries-view";
import { countryCardStats, itineraryStats } from "@/lib/country-list";
import { slotCounts, tripDocumentSlots } from "@/lib/document-slots";
import { latestPassport } from "@/lib/entry";
import { homeOf, tripLegs } from "@/lib/trip-route";

export const metadata: Metadata = { get title() { return tr("common.countries"); } };

export default async function CountriesPage() {
  const { supabase, scope } = await getScope();
  // Both scopes are loaded, so "This trip / All trips" switches without a round trip.
  const g = await loadGraph(supabase, scope.trips, scope.trips.map((t) => t.id), { days: true, places: true, expenses: true, entries: true, documents: true, bookings: true });
  const tripId = scope.isAll ? null : (scope.activeTrip?.id ?? null);
  const passport = latestPassport(g.documents);
  const home = homeOf(scope.settings);
  // The same "Required for this trip" slots the country's Documents tab shows, counted for the prep %.
  const slots: Record<string, { filled: number; total: number }> = {};
  for (const t of g.trips) {
    const stops = g.countries.filter((c) => c.trip_id === t.id);
    if (!stops.length) continue;
    const legs = tripLegs({ countries: stops, cities: g.cities, days: g.days, items: g.items, bookings: g.bookings, home });
    for (const [id, list] of Object.entries(tripDocumentSlots({ trip: t, countries: stops, documents: g.documents, passport, bookings: g.bookings, entries: g.entries, legs }))) slots[id] = slotCounts(list);
  }
  return (
    <CountriesView
      countries={g.countries}
      cityCounts={Object.fromEntries(g.countries.map((c) => [c.id, g.cities.filter((x) => x.trip_country_id === c.id).length]))}
      stats={itineraryStats(g.days, g.items)}
      cardStats={countryCardStats({ countries: g.countries, cities: g.cities, days: g.days, items: g.items, places: g.places, expenses: g.expenses, entries: g.entries, documents: g.documents, slots })}
      trips={g.trips.map((t) => ({ id: t.id, title: t.title, dream: isDreamTrip(t) }))}
      tripId={tripId}
      currency={scope.baseCurrency}
    />
  );
}
