import { summarizeBudget } from "@/lib/budget";
import { loadGraph } from "@/lib/data";
import { getRates } from "@/lib/fx";
import { loadCash } from "@/lib/server/cash";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { stopLegPrices, tripLegCosts, unpricedWarning } from "@/lib/leg-costs";
import { BudgetView } from "@/components/budget/budget-view";
import type { SectionContext } from "./bookings-section";

export async function BudgetSection({ supabase, scope, tripIds, tripId, tab }: SectionContext & { tripId: string | null; tab?: string | string[] }) {
  const [g, cash, rates] = await Promise.all([loadGraph(supabase, scope.trips, tripIds, { expenses: true, receipts: true, days: true, bookings: true }), loadCash(supabase, scope.baseCurrency), getRates(scope.baseCurrency)]);
  // Legs into each country and home that no estimate or booking prices: the totals may be too low.
  const unpriced = g.trips.flatMap((t) => {
    const countries = g.countries.filter((c) => c.trip_id === t.id);
    const ids = new Set(countries.map((c) => c.id));
    const days = g.days.filter((d) => ids.has(d.trip_country_id));
    const dayIds = new Set(days.map((d) => d.id));
    const bookings = g.bookings.filter((b) => b.trip_id === t.id);
    const legs = tripLegs({ countries, cities: g.cities.filter((c) => ids.has(c.trip_country_id)), days, items: g.items.filter((i) => dayIds.has(i.day_id)), bookings, home: homeOf(scope.settings) });
    return tripLegCosts(legs, g.expenses.filter((e) => e.trip_id === t.id), bookings, scope.baseCurrency, stopLegPrices(g.countries), rates).filter((l) => l.amount == null);
  });
  return (
    <BudgetView
      legWarning={unpricedWarning(unpriced.length)}
      unpricedLegs={unpriced.slice(0, 4).map((l) => l.label)}
      expenses={g.expenses}
      summary={summarizeBudget(g.expenses, g.trips, g.countries)}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag, trip_id: c.trip_id }))}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name, trip_country_id: c.trip_country_id }))}
      trips={g.trips.map((t) => ({ id: t.id, title: t.title }))}
      baseCurrency={scope.baseCurrency}
      cash={cash}
      receipts={g.receipts}
      allTrips={scope.trips.map((t) => ({ id: t.id, title: t.title }))}
      defaultTripId={tripId}
      initialTab={tab === "cash" ? "cash" : "overview"}
    />
  );
}
