import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { cityCardInfo } from "@/lib/city-list";
import { CitiesView } from "@/components/cities/cities-view";

export const metadata: Metadata = { get title() { return tr("common.cities"); } };

export default async function CitiesPage() {
  const { supabase, scope } = await getScope();
  const g = await loadGraph(supabase, scope.trips, scope.tripIds, { days: true, places: true, bookings: true, expenses: true });
  return (
    <CitiesView
      cities={g.cities}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag }))}
      placeCounts={Object.fromEntries(g.cities.map((c) => [c.id, g.places.filter((p) => p.city_id === c.id).length]))}
      info={cityCardInfo({ trips: g.trips, countries: g.countries, cities: g.cities, days: g.days, items: g.items, bookings: g.bookings, expenses: g.expenses, settings: scope.settings })}
      currency={scope.baseCurrency}
      dayCounts={Object.fromEntries(g.cities.map((c) => [c.id, g.days.filter((d) => d.city_id === c.id).length]))}
    />
  );
}
