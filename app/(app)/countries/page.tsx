import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { isDreamTrip } from "@/lib/map-status";
import { CountriesView } from "@/components/countries/countries-view";
import { countryCardStats, itineraryStats } from "@/lib/country-list";

export const metadata: Metadata = { title: "Countries" };

export default async function CountriesPage() {
  const { supabase, scope } = await getScope();
  // Both scopes are loaded, so "This trip / All trips" switches without a round trip.
  const g = await loadGraph(supabase, scope.trips, scope.trips.map((t) => t.id), { days: true, places: true, expenses: true, entries: true, documents: true });
  const tripId = scope.isAll ? null : (scope.activeTrip?.id ?? null);
  return (
    <CountriesView
      countries={g.countries}
      cityCounts={Object.fromEntries(g.countries.map((c) => [c.id, g.cities.filter((x) => x.trip_country_id === c.id).length]))}
      stats={itineraryStats(g.days, g.items)}
      cardStats={countryCardStats({ countries: g.countries, cities: g.cities, days: g.days, items: g.items, places: g.places, expenses: g.expenses, entries: g.entries, documents: g.documents })}
      trips={g.trips.map((t) => ({ id: t.id, title: t.title, dream: isDreamTrip(t) }))}
      tripId={tripId}
      currency={scope.baseCurrency}
    />
  );
}
