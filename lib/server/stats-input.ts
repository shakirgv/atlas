import "server-only";
import { getScope, type Scope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { loadMapData } from "@/lib/map-data";
import { getRates } from "@/lib/fx";
import { offsetMinutesAt } from "@/lib/timezones";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { selectInBatches } from "@/lib/in-batches";
import { addDays, buildModel, DEFAULT_HOME, parseYear, statsYears, type StatsInput, type StatsMemory, type YearFilter } from "@/lib/stats";
import { todayIso } from "@/lib/dates";
import { loadFlights, syncBookingFlights } from "@/lib/server/flights";
import { loadDishRows, statsDishes } from "@/lib/server/food";
import { airMinutes, isNightFlight, routeLabel, viewFlight, type FlightRow } from "@/lib/flights";
import type { ServerSupabase } from "@/lib/supabase/server";
import { collectionVisits, loadCollectionRows } from "@/lib/server/collection-rows";

/** Money on the stats pages is in AZN. Expenses are stored converted to the base currency; any other base is converted with the cached rates. */
const STATS_CURRENCY = "AZN";

type Supa = Awaited<ReturnType<typeof getScope>>["supabase"] | ServerSupabase;

/**
 * Memories with their photo counts, without signing any photo URL. Photos hang off a memory either as
 * `entity_type = 'memory'` or, after 011_dashboard.sql, through `memory_id`; before that the second query is empty.
 */
async function loadMemoryCounts(supabase: Supa, tripIds: string[]): Promise<StatsMemory[]> {
  if (!tripIds.length) return [];
  // "*" so a database before 026 (no is_draft yet) still answers. Drafts don't count.
  const mem = await selectInBatches<{ id: string; trip_id: string; date: string; is_draft?: boolean }>(tripIds, (ids) => supabase.from("memories").select("*").in("trip_id", ids));
  const rows = (mem.data ?? []).filter((m) => !m.is_draft);
  if (!rows.length) return [];
  const memIds = rows.map((r) => r.id);
  const [own, attached] = await Promise.all([
    selectInBatches<{ id: string; entity_id: string }>(memIds, (ids) => supabase.from("photos").select("id, entity_id").eq("entity_type", "memory").in("entity_id", ids)),
    selectInBatches<{ id: string; memory_id: string | null }>(memIds, (ids) => supabase.from("photos").select("id, memory_id").in("memory_id", ids)),
  ]);
  const perMemory = new Map<string, Set<string>>();
  const add = (memoryId: string | null, photoId: string) => memoryId && (perMemory.get(memoryId) ?? perMemory.set(memoryId, new Set()).get(memoryId)!).add(photoId);
  for (const p of own.data ?? []) add(p.entity_id, p.id);
  for (const p of attached.data ?? []) add(p.memory_id, p.id);
  return rows.map((r) => ({ id: r.id, tripId: r.trip_id, date: r.date, photos: perMemory.get(r.id)?.size ?? 0 }));
}

/** Everything the Travel Stats and Achievements pages compute from, ready to send to the browser. */
export async function loadStatsInput(rawYear: string | string[] | undefined): Promise<{ input: StatsInput; year: YearFilter; hasTrips: boolean }> {
  const { supabase, scope: full } = await getScope();
  // Sample trips are a demo: they stay out of every count.
  const scope = { ...full, trips: full.trips.filter((t) => !t.is_sample) };
  // Flights booked or changed elsewhere (the assistant, a date shift) reach the log before it is counted.
  await syncBookingFlights(supabase, new Date()).catch(() => false);
  const { input } = await buildStatsInput(supabase, scope);
  const year = parseYear(rawYear, statsYears(buildModel(input)));
  return { input, year, hasTrips: scope.trips.length > 0 };
}

/**
 * The stats input for these trips (sample trips already left out), and the graph it was made from. The recap
 * asks for more of the graph (memories, bookings, packing) with `extra`, so nothing is loaded twice.
 */
export async function buildStatsInput(supabase: Supa, scope: Pick<Scope, "userId" | "email" | "settings" | "baseCurrency" | "trips">, extra: Parameters<typeof loadGraph>[3] = {}) {
  const allIds = scope.trips.map((t) => t.id);
  const [g, map, memories, flightLog, collectionRows, dishRows] = await Promise.all([
    loadGraph(supabase, scope.trips, allIds, { places: true, expenses: true, days: true, ...extra }),
    loadMapData(supabase, { ...scope, tripIds: allIds, isAll: true, activeTrip: null }),
    loadMemoryCounts(supabase, allIds),
    loadFlights(supabase, { sync: false, userId: scope.userId }).catch(() => ({ missing: true, rows: [] as FlightRow[] })),
    // Stats → Collections: what I marked Visited counts for the badges. Empty before 033_collections.sql.
    loadCollectionRows(supabase).catch(() => ({ missing: true, items: [], collections: [] })),
    loadDishRows(supabase).catch(() => ({ missing: true, rows: [] })),
  ]);
  // The flight log, cancelled flights and those of trips left out (sample trips) excluded.
  const tripSet = new Set(allIds);
  const now = new Date();
  const flights = flightLog.rows
    .filter((r) => !r.trip_id || tripSet.has(r.trip_id))
    .map((r) => viewFlight(r, now))
    .filter((f) => f.shown !== "cancelled")
    .map((f) => ({ id: f.id, tripId: f.trip_id, date: f.date, status: f.shown as "completed" | "upcoming", km: f.km, minutes: airMinutes(f), airline: f.airline_code ?? f.airline_name?.trim().toLowerCase() ?? null, airlineName: f.airline_name ?? f.airline_code, route: routeLabel(f), night: isNightFlight(f) }));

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
  const stayArrive = new Map(g.countries.map((c) => [c.id, c.arrive_date]));
  const itemsPerDay = new Map<string, number>();
  for (const i of g.items) itemsPerDay.set(i.day_id, (itemsPerDay.get(i.day_id) ?? 0) + 1);

  const input: StatsInput = {
    today: todayIso(),
    currency,
    home,
    trips: scope.trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start: t.start_date, end: t.end_date, travellers: t.travellers ?? null, budget: t.total_budget != null ? Number(t.total_budget) * rate : null })),
    stays: g.countries.map((c) => ({ id: c.id, tripId: c.trip_id, code: c.code, arrive: c.arrive_date, depart: c.depart_date })),
    cities: g.cities.map((c) => ({ id: c.id, tripId: stayTrip.get(c.trip_country_id) ?? "", stayId: c.trip_country_id, name: c.name, code: c.country_code, lat: c.lat, lng: c.lng, arrive: c.arrive_date, depart: c.depart_date, elevation: null })),
    places: g.places.map((p) => ({ id: p.id, tripId: stayTrip.get(g.cities.find((c) => c.id === p.city_id)?.trip_country_id ?? "") ?? "", cityId: p.city_id, name: p.name, code: p.country_code, category: p.category })),
    expenses: g.expenses.map((e) => ({
      id: e.id,
      tripId: e.trip_id,
      code: (e.trip_country_id && stayCode.get(e.trip_country_id)) || (e.city_id && cityCode.get(e.city_id)) || null,
      category: e.category,
      kind: e.kind,
      amount: Number(e.amount_base) * rate,
      date: e.date,
      currency: e.currency,
    })),
    legs: map.trips.flatMap((t) =>
      t.legs.map((l) => {
        const date = l.date ?? l.from.depart ?? l.to.arrive ?? t.start;
        const fromTz = tzAt(l.from.lat, l.from.lng, l.from.home);
        const toTz = tzAt(l.to.lat, l.to.lng, l.to.home);
        return { tripId: t.id, date, mode: l.mode, km: l.km, fromOffset: fromTz ? offsetMinutesAt(fromTz, date ?? todayIso()) : null, toOffset: toTz ? offsetMinutesAt(toTz, date ?? todayIso()) : null };
      }),
    ),
    memories,
    itinerary: g.days.map((d) => {
      const arrive = stayArrive.get(d.trip_country_id) ?? null;
      return { tripId: stayTrip.get(d.trip_country_id) ?? "", date: d.date ?? (arrive ? addDays(arrive, d.day_number - 1) : null), items: itemsPerDay.get(d.id) ?? 0 };
    }),
    birthDate: (st as { birth_date?: string | null } | null)?.birth_date ?? null,
    flights,
    collectionVisits: collectionVisits(collectionRows.items),
    // The Food log; dishes logged in a sample trip stay out like the trip.
    food: statsDishes(dishRows.rows.filter((r) => !r.trip_id || tripSet.has(r.trip_id))),
  };
  return { input, g, map, collectionRows };
}
