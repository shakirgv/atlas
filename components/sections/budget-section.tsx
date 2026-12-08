import { summarizeBudget } from "@/lib/budget";
import { loadGraph } from "@/lib/data";
import { loadCash } from "@/lib/server/cash";
import { BudgetView } from "@/components/budget/budget-view";
import type { SectionContext } from "./bookings-section";

export async function BudgetSection({ supabase, scope, tripIds, tripId, tab }: SectionContext & { tripId: string | null; tab?: string | string[] }) {
  const [g, cash] = await Promise.all([loadGraph(supabase, scope.trips, tripIds, { expenses: true, receipts: true }), loadCash(supabase, scope.baseCurrency)]);
  return (
    <BudgetView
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
