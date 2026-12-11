import { tr } from "@/lib/i18n";
/**
 * Every number on the Travel Stats page, in one pure, typed module: no database, no DOM, no clock.
 * The server prepares a `StatsInput` (app/(app)/stats/page.tsx), and the page computes the view for the
 * selected year in the browser, so switching years needs no round trip.
 *
 * Definitions, used everywhere:
 * - Completed: a trip whose end date is past (or with no dates but marked Completed). Of an ongoing trip,
 *   only what has already started counts. Only completed data counts as visited, spent or days on the road.
 * - Planned: anything else that isn't a dream (future trips, the rest of an ongoing trip).
 * - Dream: a trip with status `dreaming` (lib/map-status.ts). Left out of every number.
 * - Countries: the 195 UN-recognised countries are the denominator. Territories are counted apart.
 * - Continents: seven (lib/continents.ts).
 */
import { isDreamTrip } from "@/lib/map-status";
import { continentOfCountry, isUnCountry, SEVEN_CONTINENTS, UN_COUNTRIES_BY_CONTINENT, UN_COUNTRY_CODES, type Continent } from "@/lib/continents";
import { haversineKm } from "@/lib/utils";
import { fmtDistance, compareText, fmtNumber } from "@/lib/format";
import type { CollectionVisit } from "@/lib/collections";
import type { StatsDish } from "@/lib/food";

export const WORLD_COUNTRIES = 195;
export const EARTH_CIRCUMFERENCE_KM = 40_075;
export const FLIGHT_SPEED_KMH = 800;
export const FLIGHT_OVERHEAD_H = 0.5;
export const COUNTRY_MILESTONES = [1, 5, 10, 25, 50, 100, 195] as const;
/** Baku: "home" when the settings don't have one. */
export const DEFAULT_HOME = { name: "Baku", lat: 40.4093, lng: 49.8671 };

/** `budget` is the trip's total budget, in the stats currency. */
export type StatsTrip = { id: string; title: string; status: string; start: string | null; end: string | null; travellers: number | null; budget?: number | null };
/** One country of one trip. */
export type StatsStay = { id: string; tripId: string; code: string; arrive: string | null; depart: string | null };
export type StatsCity = { id: string; tripId: string; stayId: string; name: string; code: string; lat: number | null; lng: number | null; arrive: string | null; depart: string | null; elevation: number | null };
export type StatsPlace = { id: string; tripId: string; cityId: string; name: string; code: string; category?: string };
/** `amount` is already in the base currency. */
/** `amount` is already in the base currency; `currency` is the one it was paid in. */
export type StatsExpense = { id: string; tripId: string; code: string | null; category: string; kind: string; amount: number; date: string; currency?: string };
/** A memory and how many photos it holds. */
export type StatsMemory = { id: string; tripId: string; date: string; photos: number };
/** One itinerary day: its date (worked out from the country's arrival when unset) and how many items it has. */
export type StatsItineraryDay = { tripId: string; date: string | null; items: number };
/** One leg of the World Map route (home → cities → home). Offsets are UTC offsets in minutes at each end. */
export type StatsLeg = { tripId: string; date: string | null; mode: string | null; km: number | null; fromOffset: number | null; toOffset: number | null };

/**
 * One flight of the log (Bookings → Flights), cancelled ones left out. When the log has any, it replaces the
 * estimated flights and hours in the air.
 */
export type StatsFlight = { id: string; tripId: string | null; date: string; status: "completed" | "upcoming"; km: number | null; minutes: number; airline: string | null; airlineName: string | null; route: string; night: boolean };

export type StatsInput = {
  today: string;
  currency: string;
  home: { name: string; lat: number; lng: number };
  trips: StatsTrip[];
  stays: StatsStay[];
  cities: StatsCity[];
  places: StatsPlace[];
  expenses: StatsExpense[];
  legs: StatsLeg[];
  memories?: StatsMemory[];
  itinerary?: StatsItineraryDay[];
  /** From Settings → Home; YYYY-MM-DD. Only the month and day are used. */
  birthDate?: string | null;
  /** The flight log; empty or missing before 032_flights.sql or without flights. */
  flights?: StatsFlight[];
  /** UNESCO sites, capitals and wonders I marked Visited (Stats → Collections); missing before 033_collections.sql. */
  collectionVisits?: CollectionVisit[];
  /** The Food log (/food); missing before 034_food.sql. */
  food?: StatsDish[];
};

export type Phase = "completed" | "planned";
export type TripPhase = "completed" | "ongoing" | "planned" | "dream" | "cancelled";
export type YearFilter = number | "all";

// ---------- dates (ISO strings, UTC arithmetic: no time zone can shift a day) ----------

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);

/** Inclusive day count, 0 without both dates or when they're backwards. */
export function dayCount(start: string | null, end: string | null) {
  if (!start || !end) return 0;
  const n = Math.round((toMs(end) - toMs(start)) / DAY) + 1;
  return n > 0 ? n : 0;
}

export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  const a = toMs(start);
  const b = toMs(end);
  if (!(b >= a) || b - a > 3660 * DAY) return out;
  for (let t = a; t <= b; t += DAY) out.push(toIso(t));
  return out;
}

const yearOf = (iso: string | null | undefined) => (iso ? Number(iso.slice(0, 4)) : null);

/** Does start..end touch the year? Missing dates fall back to the one that exists. */
export function inYear(start: string | null, end: string | null, year: YearFilter) {
  if (year === "all") return true;
  const s = start ?? end;
  const e = end ?? start;
  if (!s || !e) return false;
  return s.slice(0, 4) <= String(year) && String(year) <= e.slice(0, 4);
}

// ---------- phases ----------

export function tripPhase(t: Pick<StatsTrip, "status" | "start" | "end">, today: string): TripPhase {
  if (isDreamTrip(t)) return "dream";
  if (t.status === "cancelled") return "cancelled";
  if (t.end && t.end < today) return "completed";
  if (t.start && t.start <= today) return "ongoing";
  if (!t.start && !t.end && t.status === "completed") return "completed";
  return "planned";
}

/** The phase of something in a trip that starts on `date`; null when it doesn't count at all (dream, cancelled). */
export function phaseOn(tp: TripPhase, date: string | null, today: string): Phase | null {
  if (tp === "completed" || tp === "planned") return tp;
  if (tp === "ongoing") return date && date <= today ? "completed" : "planned";
  return null;
}

// ---------- the model: every trip's days, stays, cities, places, legs and expenses with a phase ----------

export type DayInfo = { date: string; phase: Phase; tripId: string; tripTitle: string; place: string };

type Tagged<T> = T & { phase: Phase };

export type StatsModel = {
  input: StatsInput;
  phaseOf: Map<string, TripPhase>;
  trips: StatsTrip[];
  stays: Tagged<StatsStay>[];
  cities: Tagged<StatsCity>[];
  places: Tagged<StatsPlace>[];
  expenses: Tagged<StatsExpense>[];
  legs: Tagged<StatsLeg>[];
  /** Date → the trip day; completed wins over planned when two trips share a date. */
  days: Map<string, DayInfo>;
  /** Trip id → its dates. */
  tripDays: Map<string, string[]>;
};

/** Tags everything with a phase and drops dream and cancelled trips. Build once, filter by year after. */
export function buildModel(input: StatsInput): StatsModel {
  const today = input.today;
  const phaseOf = new Map(input.trips.map((t) => [t.id, tripPhase(t, today)]));
  const counts = (id: string) => {
    const p = phaseOf.get(id);
    return p !== undefined && p !== "dream" && p !== "cancelled";
  };
  const trips = input.trips.filter((t) => counts(t.id));
  const tripById = new Map(trips.map((t) => [t.id, t]));
  const tag = <T extends { tripId: string }>(rows: T[], dateOf: (r: T) => string | null): Tagged<T>[] =>
    rows.flatMap((r) => {
      const ph = phaseOn(phaseOf.get(r.tripId) ?? "dream", dateOf(r), today);
      return ph ? [{ ...r, phase: ph }] : [];
    });

  const stayById = new Map(input.stays.map((s) => [s.id, s]));
  const stays = tag(input.stays, (s) => s.arrive ?? tripById.get(s.tripId)?.start ?? null);
  const cities = tag(input.cities, (c) => c.arrive ?? stayById.get(c.stayId)?.arrive ?? tripById.get(c.tripId)?.start ?? null);
  const cityPhase = new Map(cities.map((c) => [c.id, c.phase]));
  const places = input.places.flatMap((p) => (cityPhase.has(p.cityId) ? [{ ...p, phase: cityPhase.get(p.cityId)! }] : []));
  const expenses = tag(input.expenses, (e) => e.date);
  const legs = tag(input.legs, (l) => l.date ?? tripById.get(l.tripId)?.start ?? null);

  const days = new Map<string, DayInfo>();
  const tripDays = new Map<string, string[]>();
  for (const t of trips) {
    const own = input.stays.filter((s) => s.tripId === t.id && s.arrive && s.depart);
    const ownCities = input.cities.filter((c) => c.tripId === t.id && c.arrive && c.depart);
    const set = new Set<string>();
    const where = new Map<string, string>();
    for (const s of own) for (const d of eachDay(s.arrive!, s.depart!)) {
      set.add(d);
      if (!where.has(d)) where.set(d, s.code);
    }
    if (!set.size && t.start && t.end) for (const d of eachDay(t.start, t.end)) set.add(d);
    for (const c of ownCities) for (const d of eachDay(c.arrive!, c.depart!)) if (set.has(d)) where.set(d, c.name);
    const list = [...set].sort();
    tripDays.set(t.id, list);
    for (const d of list) {
      const phase = phaseOn(phaseOf.get(t.id)!, d, today)!;
      const prev = days.get(d);
      if (prev && (prev.phase === "completed" || phase === "planned")) continue;
      days.set(d, { date: d, phase, tripId: t.id, tripTitle: t.title, place: where.get(d) ?? "" });
    }
  }
  return { input, phaseOf, trips, stays, cities, places, expenses, legs, days, tripDays };
}

// ---------- the view for one year ----------

export type CountryCounts = {
  /** UN countries visited. */
  visited: number;
  /** UN countries planned and not yet visited, never more than what's left of the 195. */
  planned: number;
  territories: number;
  plannedTerritories: number;
  /** Percent of the 195, unrounded. */
  worldPct: number;
  visitedCodes: string[];
  plannedCodes: string[];
};

export type ContinentRow = { name: Continent; total: number; visited: string[]; planned: string[]; territoriesVisited: string[] };

export type RecordSet = {
  longestTrip: { id: string; title: string; days: number } | null;
  mostVisited: { code: string; trips: number; days: number } | null;
  longestStay: { code: string; tripTitle: string; days: number } | null;
};

export type DistanceStats = {
  km: number;
  earthLaps: number;
  flights: number;
  airHours: number;
  timeZones: number;
  legs: number;
  /** Flights and hours come from the flight log, not the estimate. */
  fromLog?: boolean;
};

export type ExtremePoint = { kind: "north" | "south" | "farthest" | "highest"; label: string; city: string; code: string; lat: number; lng: number; value: string };

export type SpendRow = { key: string; label: string; amount: number; days: number; perDay: number };
export type SpendingStats = { total: number; planned: number; perDay: number; byCategory: { category: string; amount: number }[]; byCountry: SpendRow[]; byTrip: SpendRow[] };

export type TimelineYear = { year: number; completedDays: number; plannedDays: number; trips: number; countries: number; cities: number };

export type CalendarCell = { date: string; day: DayInfo | null; inRange: boolean };
export type CalendarMonth = { key: string; label: string; completed: number; planned: number };
export type Calendar = { start: string; end: string; weeks: CalendarCell[][]; months: CalendarMonth[] };

export type FlagEntry = { code: string; continent: Continent; status: "visited" | "planned" | "none"; visits: number };

export type StatsView = {
  year: YearFilter;
  countries: CountryCounts;
  continents: ContinentRow[];
  continentsVisited: number;
  cities: { visited: number; planned: number };
  places: { visited: number; planned: number };
  days: { completed: number; planned: number };
  trips: { completed: number; planned: number };
  records: { completed: RecordSet; planned: RecordSet };
  distance: { completed: DistanceStats; planned: DistanceStats };
  extremes: { completed: ExtremePoint[]; planned: ExtremePoint[] };
  spending: SpendingStats;
  milestone: { target: number; toGo: number } | null;
  flags: FlagEntry[];
};

const unique = <T>(xs: T[]) => [...new Set(xs)];
const placeKey = (name: string, code: string) => `${name.trim().toLowerCase()}|${code}`;

function stayInYear(s: { arrive: string | null; depart: string | null; tripId: string }, m: StatsModel, year: YearFilter) {
  if (year === "all") return true;
  if (s.arrive || s.depart) return inYear(s.arrive, s.depart, year);
  const t = m.trips.find((x) => x.id === s.tripId);
  return inYear(t?.start ?? null, t?.end ?? null, year);
}

export function countryCounts(stays: Tagged<StatsStay>[]): CountryCounts {
  const visited = unique(stays.filter((s) => s.phase === "completed").map((s) => s.code));
  const vSet = new Set(visited);
  const planned = unique(stays.filter((s) => s.phase === "planned" && !vSet.has(s.code)).map((s) => s.code));
  const un = visited.filter(isUnCountry);
  const unPlanned = planned.filter(isUnCountry);
  return {
    visited: un.length,
    planned: Math.min(unPlanned.length, WORLD_COUNTRIES - un.length),
    territories: visited.length - un.length,
    plannedTerritories: planned.length - unPlanned.length,
    worldPct: (un.length / WORLD_COUNTRIES) * 100,
    visitedCodes: visited,
    plannedCodes: planned,
  };
}

export function continentRows(c: CountryCounts): ContinentRow[] {
  return SEVEN_CONTINENTS.map((name) => ({
    name,
    total: UN_COUNTRIES_BY_CONTINENT[name].length,
    visited: c.visitedCodes.filter((x) => isUnCountry(x) && continentOfCountry(x) === name),
    planned: c.plannedCodes.filter((x) => isUnCountry(x) && continentOfCountry(x) === name),
    territoriesVisited: c.visitedCodes.filter((x) => !isUnCountry(x) && continentOfCountry(x) === name),
  }));
}

export function nextMilestone(visited: number) {
  const target = COUNTRY_MILESTONES.find((n) => n > visited);
  return target ? { target, toGo: target - visited } : null;
}

function records(m: StatsModel, stays: Tagged<StatsStay>[], phase: Phase, year: YearFilter): RecordSet {
  const own = stays.filter((s) => s.phase === phase);
  // A trip's length counts the days of this phase only (the done part of an ongoing trip, say).
  const lengths = m.trips
    .map((t) => ({ id: t.id, title: t.title, days: (m.tripDays.get(t.id) ?? []).filter((d) => phaseOn(m.phaseOf.get(t.id)!, d, m.input.today) === phase && (year === "all" || d.startsWith(String(year)))).length }))
    .filter((t) => t.days > 0)
    .sort((a, b) => b.days - a.days || compareText(a.title, b.title));
  const tripsPer = new Map<string, Set<string>>();
  const daysPer = new Map<string, number>();
  for (const s of own) {
    (tripsPer.get(s.code) ?? tripsPer.set(s.code, new Set()).get(s.code)!).add(s.tripId);
    daysPer.set(s.code, (daysPer.get(s.code) ?? 0) + dayCount(s.arrive, s.depart));
  }
  const most = [...tripsPer].map(([code, t]) => ({ code, trips: t.size, days: daysPer.get(code) ?? 0 })).sort((a, b) => b.trips - a.trips || b.days - a.days || a.code.localeCompare(b.code))[0];
  const titles = new Map(m.trips.map((t) => [t.id, t.title]));
  const longest = own.map((s) => ({ code: s.code, tripTitle: titles.get(s.tripId) ?? "", days: dayCount(s.arrive, s.depart) })).filter((s) => s.days > 0).sort((a, b) => b.days - a.days)[0];
  return { longestTrip: lengths[0] ?? null, mostVisited: most ?? null, longestStay: longest ?? null };
}

export function distanceStats(legs: { mode: string | null; km: number | null; fromOffset: number | null; toOffset: number | null }[]): DistanceStats {
  let km = 0;
  let flights = 0;
  let flightKm = 0;
  let tzMin = 0;
  for (const l of legs) {
    const d = l.km ?? 0;
    km += d;
    if (l.mode === "flight") {
      flights++;
      flightKm += d;
    }
    if (l.fromOffset != null && l.toOffset != null) tzMin += Math.abs(l.toOffset - l.fromOffset);
  }
  return {
    km: Math.round(km),
    earthLaps: km / EARTH_CIRCUMFERENCE_KM,
    flights,
    airHours: flightKm / FLIGHT_SPEED_KMH + flights * FLIGHT_OVERHEAD_H,
    timeZones: Math.round(tzMin / 60),
    legs: legs.length,
  };
}

/**
 * The real flight log in place of the estimate: flights and hours in the air from the log's completed flights
 * (planned: its upcoming ones). Distance stays the route's. Unchanged when the log is empty.
 */
export function withFlightLog(d: { completed: DistanceStats; planned: DistanceStats }, flights: StatsFlight[]): { completed: DistanceStats; planned: DistanceStats } {
  if (!flights.length) return d;
  const part = (status: StatsFlight["status"]) => flights.filter((f) => f.status === status);
  const done = part("completed");
  const next = part("upcoming");
  const hours = (list: StatsFlight[]) => list.reduce((sum, f) => sum + f.minutes, 0) / 60;
  return {
    completed: { ...d.completed, flights: done.length, airHours: hours(done), fromLog: true },
    planned: { ...d.planned, flights: next.length, airHours: hours(next), fromLog: true },
  };
}

export function extremePoints(cities: { name: string; code: string; lat: number | null; lng: number | null; elevation: number | null }[], home: StatsInput["home"]): ExtremePoint[] {
  const pts = cities.filter((c): c is typeof c & { lat: number; lng: number } => c.lat != null && c.lng != null);
  if (!pts.length) return [];
  const fmtLat = (lat: number) => `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? "N" : "S"}`;
  const north = pts.reduce((a, b) => (b.lat > a.lat ? b : a));
  const south = pts.reduce((a, b) => (b.lat < a.lat ? b : a));
  const dist = (c: { lat: number; lng: number }) => haversineKm(home, c);
  const far = pts.reduce((a, b) => (dist(b) > dist(a) ? b : a));
  const out: ExtremePoint[] = [
    { kind: "north", label: tr("stats.northernmost"), city: north.name, code: north.code, lat: north.lat, lng: north.lng, value: fmtLat(north.lat) },
    { kind: "south", label: tr("stats.southernmost"), city: south.name, code: south.code, lat: south.lat, lng: south.lng, value: fmtLat(south.lat) },
    { kind: "farthest", label: tr("stats.farthestFrom", { place: home.name }), city: far.name, code: far.code, lat: far.lat, lng: far.lng, value: fmtDistance(dist(far), { digits: 0 }) },
  ];
  const high = pts.filter((c) => c.elevation != null).sort((a, b) => b.elevation! - a.elevation!)[0];
  if (high) out.push({ kind: "highest", label: tr("stats.highest"), city: high.name, code: high.code, lat: high.lat, lng: high.lng, value: `${fmtNumber(Math.round(high.elevation!), 0)} m` });
  return out;
}

function spending(m: StatsModel, year: YearFilter, completedDays: string[]): SpendingStats {
  const inY = (e: { date: string }) => year === "all" || e.date.startsWith(String(year));
  const done = m.expenses.filter((e) => e.phase === "completed" && e.kind === "actual" && inY(e));
  const total = done.reduce((s, e) => s + e.amount, 0);
  const planned = m.expenses.filter((e) => e.phase === "planned" && inY(e)).reduce((s, e) => s + e.amount, 0);
  const sum = (rows: typeof done, key: (e: (typeof done)[number]) => string) => {
    const out = new Map<string, number>();
    for (const e of rows) out.set(key(e), (out.get(key(e)) ?? 0) + e.amount);
    return out;
  };
  // Completed days per country and per trip, from the stays.
  const countryDays = new Map<string, Set<string>>();
  const dayOk = new Set(completedDays);
  for (const s of m.stays) {
    if (s.phase !== "completed" || !s.arrive || !s.depart) continue;
    const set = countryDays.get(s.code) ?? countryDays.set(s.code, new Set()).get(s.code)!;
    for (const d of eachDay(s.arrive, s.depart)) if (dayOk.has(d)) set.add(d);
  }
  const titles = new Map(m.trips.map((t) => [t.id, t.title]));
  const row = (key: string, label: string, amount: number, days: number): SpendRow => ({ key, label, amount, days, perDay: days ? amount / days : 0 });
  const byCountry = [...sum(done, (e) => e.code ?? "")].map(([code, amount]) => row(code, code, amount, countryDays.get(code)?.size ?? 0)).sort((a, b) => b.amount - a.amount);
  const byTrip = [...sum(done, (e) => e.tripId)]
    .map(([id, amount]) => row(id, titles.get(id) ?? "", amount, completedDays.filter((d) => m.days.get(d)?.tripId === id).length))
    .sort((a, b) => b.amount - a.amount);
  const byCategory = [...sum(done, (e) => e.category)].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  return { total, planned, perDay: completedDays.length ? total / completedDays.length : 0, byCategory, byCountry, byTrip };
}

export function computeStats(m: StatsModel, year: YearFilter): StatsView {
  const stays = m.stays.filter((s) => stayInYear(s, m, year));
  const countries = countryCounts(stays);
  const continents = continentRows(countries);
  const visitedSet = new Set(countries.visitedCodes);
  const continentsVisited = new Set(countries.visitedCodes.map(continentOfCountry).filter(Boolean)).size;

  const cities = m.cities.filter((c) => stayInYear({ arrive: c.arrive, depart: c.depart, tripId: c.tripId }, m, year) && (c.arrive || c.depart || stays.some((s) => s.id === c.stayId)));
  const vCities = new Set(cities.filter((c) => c.phase === "completed").map((c) => placeKey(c.name, c.code)));
  const pCities = new Set(cities.filter((c) => c.phase === "planned").map((c) => placeKey(c.name, c.code)).filter((k) => !vCities.has(k)));
  const cityIds = new Set(cities.map((c) => c.id));
  const places = m.places.filter((p) => cityIds.has(p.cityId));
  const vPlaces = new Set(places.filter((p) => p.phase === "completed").map((p) => placeKey(p.name, p.code)));
  const pPlaces = new Set(places.filter((p) => p.phase === "planned").map((p) => placeKey(p.name, p.code)).filter((k) => !vPlaces.has(k)));

  const dayList = [...m.days.values()].filter((d) => year === "all" || d.date.startsWith(String(year)));
  const completedDays = dayList.filter((d) => d.phase === "completed").map((d) => d.date);
  const completedTrips = new Set(dayList.filter((d) => d.phase === "completed").map((d) => d.tripId));
  const plannedTrips = new Set(dayList.filter((d) => d.phase === "planned").map((d) => d.tripId));
  // Undated trips have no days: count them by phase in "All time".
  if (year === "all") for (const t of m.trips) if (!(m.tripDays.get(t.id) ?? []).length) (m.phaseOf.get(t.id) === "completed" ? completedTrips : plannedTrips).add(t.id);
  for (const id of completedTrips) if (m.phaseOf.get(id) !== "ongoing") plannedTrips.delete(id);

  const legs = m.legs.filter((l) => year === "all" || yearOf(l.date ?? m.trips.find((t) => t.id === l.tripId)?.start) === year);
  const flags: FlagEntry[] = UN_COUNTRY_CODES.map((code) => ({
    code,
    continent: continentOfCountry(code)!,
    status: visitedSet.has(code) ? "visited" : countries.plannedCodes.includes(code) ? "planned" : "none",
    visits: new Set(stays.filter((s) => s.code === code && s.phase === "completed").map((s) => s.tripId)).size,
  }));

  return {
    year,
    countries,
    continents,
    continentsVisited,
    cities: { visited: vCities.size, planned: pCities.size },
    places: { visited: vPlaces.size, planned: pPlaces.size },
    days: { completed: completedDays.length, planned: dayList.length - completedDays.length },
    trips: { completed: completedTrips.size, planned: plannedTrips.size },
    records: { completed: records(m, stays, "completed", year), planned: records(m, stays, "planned", year) },
    distance: withFlightLog(
      { completed: distanceStats(legs.filter((l) => l.phase === "completed")), planned: distanceStats(legs.filter((l) => l.phase === "planned")) },
      (m.input.flights ?? []).filter((f) => year === "all" || f.date.startsWith(String(year))),
    ),
    extremes: { completed: extremePoints(cities.filter((c) => c.phase === "completed"), m.input.home), planned: extremePoints(cities.filter((c) => c.phase === "planned"), m.input.home) },
    spending: spending(m, year, completedDays),
    milestone: nextMilestone(countries.visited),
    flags,
  };
}

/** "All time" plus every year with a trip day or a dated trip, and the current year; newest first. */
export function statsYears(m: StatsModel): number[] {
  const ys = new Set<number>([Number(m.input.today.slice(0, 4))]);
  for (const d of m.days.keys()) ys.add(Number(d.slice(0, 4)));
  for (const t of m.trips) for (const d of [t.start, t.end]) if (d) ys.add(Number(d.slice(0, 4)));
  for (const f of m.input.flights ?? []) ys.add(Number(f.date.slice(0, 4)));
  for (const d of m.input.food ?? []) if (d.status === "tried" && d.date) ys.add(Number(d.date.slice(0, 4)));
  return [...ys].sort((a, b) => b - a);
}

export function parseYear(raw: string | string[] | null | undefined, years: number[]): YearFilter {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && years.includes(n) ? n : "all";
}

/** Days on the road per year, completed and planned, with trips, countries and cities for the tooltip. */
export function timeline(m: StatsModel): TimelineYear[] {
  return statsYears(m)
    .slice()
    .sort((a, b) => a - b)
    .map((year) => {
      const days = [...m.days.values()].filter((d) => d.date.startsWith(String(year)));
      const stays = m.stays.filter((s) => stayInYear(s, m, year));
      const cities = m.cities.filter((c) => inYear(c.arrive ?? c.depart, c.depart ?? c.arrive, year));
      return {
        year,
        completedDays: days.filter((d) => d.phase === "completed").length,
        plannedDays: days.filter((d) => d.phase === "planned").length,
        trips: new Set(days.map((d) => d.tripId)).size,
        countries: new Set(stays.map((s) => s.code)).size,
        cities: new Set(cities.map((c) => placeKey(c.name, c.code))).size,
      };
    });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A GitHub-style grid: the year, or the 12 months up to today for "All time". Weeks start on Monday. */
export function calendar(m: StatsModel, year: YearFilter): Calendar {
  const today = m.input.today;
  const start = year === "all" ? `${addDays(today, -364).slice(0, 7)}-01` : `${year}-01-01`;
  const end = year === "all" ? today : `${year}-12-31`;
  const dow = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
  const first = addDays(start, -dow(start));
  const last = addDays(end, 6 - dow(end));
  const weeks: CalendarCell[][] = [];
  let week: CalendarCell[] = [];
  for (const d of eachDay(first, last)) {
    const inRange = d >= start && d <= end;
    week.push({ date: d, day: inRange ? (m.days.get(d) ?? null) : null, inRange });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  const months: CalendarMonth[] = [];
  for (let k = start.slice(0, 7); k <= end.slice(0, 7); k = addDays(`${k}-28`, 7).slice(0, 7)) {
    const ds = [...m.days.values()].filter((d) => d.date.startsWith(k) && d.date >= start && d.date <= end);
    months.push({ key: k, label: `${MONTHS[Number(k.slice(5, 7)) - 1]}${year === "all" ? ` ${k.slice(2, 4)}` : ""}`, completed: ds.filter((d) => d.phase === "completed").length, planned: ds.filter((d) => d.phase === "planned").length });
  }
  return { start, end, weeks, months };
}
