import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { loadMapData } from "@/lib/map-data";
import { getRates } from "@/lib/fx";
import { offsetMinutesAt } from "@/lib/timezones";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { buildModel, DEFAULT_HOME, parseYear, statsYears, type StatsInput } from "@/lib/stats";
import { todayIso } from "@/lib/dates";
import { StatsView } from "@/components/stats/stats-view";

export const metadata: Metadata = { title: "Travel Stats" };

/** Money on this page is in AZN. Expenses are stored converted to the base currency; any other base is converted with the cached rates. */
const STATS_CURRENCY = "AZN";

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const [{ supabase, scope }, sp] = await Promise.all([getScope(), searchParams]);
  const allIds = scope.trips.map((t) => t.id);
  const [g, map] = await Promise.all([
    loadGraph(supabase, scope.trips, allIds, { places: true, expenses: true }),
    loadMapData(supabase, { ...scope, tripIds: allIds, isAll: true, activeTrip: null }),
  ]);

  let rate = 1;
  let currency = scope.baseCurrency;
  if (scope.baseCurrency !== STATS_CURRENCY) {
    const fx = await getRates(scope.baseCurrency);
    const r = fx?.rates[STATS_CURRENCY];
    if (r) {
      rate = r;
      currency = STATS_CURRENCY;
    }
  }

  const st = scope.settings;
  const home = st?.home_lat != null && st?.home_lng != null ? { name: st.home_city ?? "Home", lat: st.home_lat, lng: st.home_lng } : DEFAULT_HOME;
  const homeTz = st?.home_timezone ?? tzForCoords(home.lat, home.lng);
  const tzCache = new Map<string, string | null>();
  const tzAt = (lat: number | null, lng: number | null, isHome?: boolean) => {
    if (isHome) return homeTz;
    if (lat == null || lng == null) return null;
    const k = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    if (!tzCache.has(k)) tzCache.set(k, tzForCoords(lat, lng));
    return tzCache.get(k)!;
  };
  const stayCode = new Map(g.countries.map((c) => [c.id, c.code]));
  const stayTrip = new Map(g.countries.map((c) => [c.id, c.trip_id]));
  const cityCode = new Map(g.cities.map((c) => [c.id, c.country_code]));

  const input: StatsInput = {
    today: todayIso(),
    currency,
    home,
    trips: scope.trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start: t.start_date, end: t.end_date, travellers: t.travellers ?? null })),
    stays: g.countries.map((c) => ({ id: c.id, tripId: c.trip_id, code: c.code, arrive: c.arrive_date, depart: c.depart_date })),
    cities: g.cities.map((c) => ({ id: c.id, tripId: stayTrip.get(c.trip_country_id) ?? "", stayId: c.trip_country_id, name: c.name, code: c.country_code, lat: c.lat, lng: c.lng, arrive: c.arrive_date, depart: c.depart_date, elevation: null })),
    places: g.places.map((p) => ({ id: p.id, tripId: stayTrip.get(g.cities.find((c) => c.id === p.city_id)?.trip_country_id ?? "") ?? "", cityId: p.city_id, name: p.name, code: p.country_code })),
    expenses: g.expenses.map((e) => ({
      id: e.id,
      tripId: e.trip_id,
      code: (e.trip_country_id && stayCode.get(e.trip_country_id)) || (e.city_id && cityCode.get(e.city_id)) || null,
      category: e.category,
      kind: e.kind,
      amount: Number(e.amount_base) * rate,
      date: e.date,
    })),
    legs: map.trips.flatMap((t) =>
      t.legs.map((l) => {
        const date = l.date ?? l.from.depart ?? l.to.arrive ?? t.start;
        const fromTz = tzAt(l.from.lat, l.from.lng, l.from.home);
        const toTz = tzAt(l.to.lat, l.to.lng, l.to.home);
        return { tripId: t.id, date, mode: l.mode, km: l.km, fromOffset: fromTz ? offsetMinutesAt(fromTz, date ?? todayIso()) : null, toOffset: toTz ? offsetMinutesAt(toTz, date ?? todayIso()) : null };
      }),
    ),
  };
  const year = parseYear(sp.year, statsYears(buildModel(input)));

  return <StatsView input={input} initialYear={year} hasTrips={scope.trips.length > 0} />;
}
