import { placesOf, summarizeBudget, type ScopeContext } from "@/lib/budget";
import { tidyCount, tidyItems, tidyPlan } from "@/lib/budget-tidy";
import { formatMoney } from "@/lib/money";
import { loadGraph } from "@/lib/data";
import { getRates } from "@/lib/fx";
import { loadCash, tripCurrencies } from "@/lib/server/cash";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { crossingLegs, legLabel, stopLegPrices, tripLegCosts, unpricedWarning } from "@/lib/leg-costs";
import { todayIso } from "@/lib/dates";
import { parseCategoryLimits } from "@/lib/budget";
import { BudgetView } from "@/components/budget/budget-view";
import type { SectionContext } from "./bookings-section";

export async function BudgetSection({ supabase, scope, tripIds, tripId, tab }: SectionContext & { tripId: string | null; tab?: string | string[] }) {
  const [g, rates] = await Promise.all([loadGraph(supabase, scope.trips, tripIds, { expenses: true, receipts: true, days: true, bookings: true }), getRates(scope.baseCurrency)]);
  const home = homeOf(scope.settings);
  const crossing: string[] = [];
  // Legs into each country and home that no estimate or booking prices: the totals may be too low.
  const unpriced = g.trips.flatMap((t) => {
    const countries = g.countries.filter((c) => c.trip_id === t.id);
    const ids = new Set(countries.map((c) => c.id));
    const days = g.days.filter((d) => ids.has(d.trip_country_id));
    const dayIds = new Set(days.map((d) => d.id));
    const bookings = g.bookings.filter((b) => b.trip_id === t.id);
    const legs = tripLegs({ countries, cities: g.cities.filter((c) => ids.has(c.trip_country_id)), days, items: g.items.filter((i) => dayIds.has(i.day_id)), bookings, home });
    crossing.push(...crossingLegs(legs).map(legLabel));
    return tripLegCosts(legs, g.expenses.filter((e) => e.trip_id === t.id), bookings, scope.baseCurrency, stopLegPrices(g.countries), rates).filter((l) => l.amount == null);
  });
  const ctx: ScopeContext = {
    places: placesOf(g.cities, g.countries, home.name),
    crossingLabels: crossing,
    bookings: g.bookings.map((b) => ({ id: b.id, from_label: b.from_label, to_label: b.to_label, from_city: b.from_city ?? null })),
  };
  const today = todayIso();
  const trip = g.trips.length === 1 ? g.trips[0]! : null;
  // A column only 024_budget.sql adds: until it runs, new fields can't be saved.
  const migrated = Boolean(trip ? "category_limits" in trip : g.trips.some((t) => "category_limits" in t));
  const plan = tidyPlan(g.expenses, g.bookings, g.cities, ctx, scope.baseCurrency, rates);
  const cashTripId = trip?.id ?? tripId;
  const currencies = await tripCurrencies(supabase, g.countries.filter((c) => !cashTripId || c.trip_id === cashTripId));
  const cash = await loadCash(supabase, scope.baseCurrency, { tripId: cashTripId, currencies });
  const summary = summarizeBudget(g.expenses, g.trips, g.countries, { ctx, today });
  return (
    <BudgetView
      legWarning={unpricedWarning(unpriced.length)}
      unpricedLegs={unpriced.slice(0, 4).map((l) => l.label)}
      expenses={g.expenses}
      summary={summary}
      scopeCtx={ctx}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag, trip_id: c.trip_id, country_code: c.country_code }))}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name, trip_country_id: c.trip_country_id, arrive_date: c.arrive_date, depart_date: c.depart_date }))}
      trips={g.trips.map((t) => ({ id: t.id, title: t.title }))}
      trip={trip ? { id: trip.id, transitCap: Number((trip as { transit_cap?: number | null }).transit_cap ?? 0), categoryLimits: parseCategoryLimits((trip as { category_limits?: unknown }).category_limits) } : null}
      bookings={g.bookings}
      baseCurrency={scope.baseCurrency}
      cash={cash}
      currencies={currencies}
      exchangeMargin={Number((scope.settings as { exchange_margin?: number } | null)?.exchange_margin ?? 3)}
      rates={rates}
      receipts={g.receipts}
      allTrips={scope.trips.map((t) => ({ id: t.id, title: t.title }))}
      defaultTripId={tripId}
      initialTab={tab === "cash" ? "cash" : "overview"}
      today={today}
      migrated={migrated}
      tidy={migrated && tidyCount(plan) > 0 && trip ? { tripId: trip.id, count: tidyCount(plan), transit: plan.scopes.filter((s) => s.scope === "transit").length, links: plan.links.length, perDay: plan.perDay.length, flags: plan.flags.length, items: tidyItems(plan, g.expenses, { countries: g.countries, cities: g.cities, bookings: g.bookings }, (n) => formatMoney(n, scope.baseCurrency)) } : null}
    />
  );
}
