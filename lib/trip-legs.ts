import { tr } from "@/lib/i18n";
/**
 * City-level legs of one trip (home → first city → … → last city → home), with how each leg is travelled
 * and whether it is booked. Built from the route stops plus the merged day timeline (lib/timeline.ts), the
 * same one the Dashboard shows, so a booking and its itinerary stop count once.
 * Pure: runs on the server, in the browser and in tests.
 */
import { fmtRangeCompact } from "@/lib/dates";
import { distanceKm } from "@/lib/geo";
import { normalizeName } from "@/lib/normalize-name";
import { bookingDate, dayTimeline, modeInTitle, type TimelineBooking, type TimelineDay, type TimelineEntry, type TimelineStop } from "@/lib/timeline";
import { isTransportMode } from "@/lib/transport";

const TRANSPORT_TYPES = new Set(["flight", "train", "bus", "ferry", "car"]);

export type LegEnd = {
  key: string;
  name: string;
  lat: number | null;
  lng: number | null;
  home?: boolean;
  tripCountryId: string | null;
  countryCode: string | null;
  arrive: string | null;
  depart: string | null;
  /** Nights spent here, when both dates are known. */
  nights: number | null;
};

export type LegBooking = "booked" | "pending" | null;

export type TripLeg = {
  key: string;
  from: LegEnd;
  to: LegEnd;
  /** The country this leg is listed under: the one it arrives in, or the last one for the way home. */
  tripCountryId: string | null;
  /** How it's travelled: the booking's type when booked, else the itinerary's, else the route's planned mode. */
  mode: string | null;
  date: string | null;
  /** Departure time (HH:MM) when the booking or itinerary has one. */
  time: string | null;
  /** null = not booked. */
  booking: LegBooking;
  bookingTitle: string | null;
  km: number | null;
  isReturn: boolean;
};

export type LegStop = {
  key: string;
  name: string;
  lat: number | null;
  lng: number | null;
  tripCountryId: string;
  countryCode: string;
  arrive: string | null;
  depart: string | null;
  transport: string | null;
};

export type LegHome = { name: string; lat: number | null; lng: number | null };

type DayRow = TimelineDay & { trip_country_id?: string };

/** Nights between two ISO dates (18 → 20 Mar is 2 nights); null when one is missing or they're backwards. */
export function nightsOf(arrive: string | null, depart: string | null) {
  if (!arrive || !depart) return null;
  const n = Math.round((Date.parse(`${depart.slice(0, 10)}T00:00:00Z`) - Date.parse(`${arrive.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function end(s: LegStop): LegEnd {
  return { key: s.key, name: s.name, lat: s.lat, lng: s.lng, tripCountryId: s.tripCountryId, countryCode: s.countryCode, arrive: s.arrive, depart: s.depart, nights: nightsOf(s.arrive, s.depart) };
}

const homeEnd = (h: LegHome): LegEnd => ({ key: "home", name: h.name, lat: h.lat, lng: h.lng, home: true, tripCountryId: null, countryCode: null, arrive: null, depart: null, nights: null });

const km = (a: LegEnd, b: LegEnd) => (a.lat != null && a.lng != null && b.lat != null && b.lng != null ? Math.round(distanceKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng })) : null);

/** True when the text names this place ("Almaty" in "KC 123 Baku → Almaty"). */
function names(text: string, place: string) {
  const want = normalizeName(place);
  if (!want) return false;
  return ` ${normalizeName(text)} `.includes(` ${want} `);
}

type Candidate = { entry: TimelineEntry; date: string; text: string; to: string | null; from: string | null; mode: string | null };

/** A transport entry from the timeline, with the words that say where it goes. */
function candidate(entry: TimelineEntry, date: string, bookings: Map<string, TimelineBooking>): Candidate | null {
  const b = entry.bookingId ? bookings.get(entry.bookingId) : undefined;
  if (b) {
    if (!TRANSPORT_TYPES.has(b.type)) return null;
    return { entry, date, text: [b.title, b.from_label, b.to_label].filter(Boolean).join(" "), to: b.to_label, from: b.from_label, mode: b.type };
  }
  const titled = modeInTitle(entry.title);
  if (entry.type !== "transport" && !(titled && titled !== "local")) return null;
  if (titled === "local") return null;
  return { entry, date, text: entry.title, to: null, from: null, mode: titled && isTransportMode(titled) ? titled : null };
}

/** How well a transport entry fits a leg: 0 = only the date fits. */
function fit(c: Candidate, from: LegEnd, to: LegEnd) {
  let score = 0;
  if (c.to ? names(c.to, to.name) : names(c.text, to.name)) score += 2;
  if (c.from ? names(c.from, from.name) : names(c.text, from.name)) score += 1;
  // A booking that clearly goes somewhere else is another leg.
  if (c.to && !names(c.to, to.name) && to.home !== true && names(c.text, from.name) && !names(c.text, to.name)) score -= 1;
  return score;
}

/**
 * Legs of one trip in route order. `home` adds the first leg from home and the way back;
 * the way back counts as booked only when a transport booking (or itinerary item) after the last stay goes home.
 */
export function buildTripLegs({
  stops,
  home,
  days = [],
  items = [],
  bookings = [],
  cityName,
}: {
  stops: LegStop[];
  home: LegHome | null;
  days?: DayRow[];
  items?: TimelineStop[];
  bookings?: TimelineBooking[];
  cityName?: (id: string | null) => string | null;
}): TripLeg[] {
  if (!stops.length) return [];
  const byId = new Map(bookings.map((b) => [b.id, b]));
  const timelines = new Map<string, Candidate[]>();
  const onDate = (date: string | null): Candidate[] => {
    if (!date) return [];
    let list = timelines.get(date);
    if (!list) {
      list = dayTimeline({ date, days, stops: items, bookings, cityName })
        .map((e) => candidate(e, date, byId))
        .filter((c): c is Candidate => c !== null);
      timelines.set(date, list);
    }
    return list;
  };
  const used = new Set<string>();
  const pick = (from: LegEnd, to: LegEnd, dates: (string | null)[], loose: boolean) => {
    const pool = [...new Set(dates.filter((d): d is string => Boolean(d)))].flatMap(onDate).filter((c) => !used.has(c.entry.key));
    const scored = pool.map((c) => ({ c, s: fit(c, from, to) })).filter((x) => x.s >= 0);
    scored.sort((a, b) => b.s - a.s);
    const best = scored[0];
    if (!best) return null;
    // Only the date fits: take it when it is the only transport that day, so two flights on one day don't swap.
    if (best.s === 0 && !loose && scored.length > 1) return null;
    used.add(best.c.entry.key);
    return best.c;
  };
  const leg = (from: LegEnd, to: LegEnd, plannedMode: string | null, dates: (string | null)[], isReturn: boolean, tripCountryId: string | null, loose = false): TripLeg => {
    const c = pick(from, to, dates, loose);
    const badge = c?.entry.badge ?? null;
    return {
      key: `${from.key}>${to.key}${isReturn ? ">return" : ""}`,
      from,
      to,
      tripCountryId,
      mode: c?.mode ?? plannedMode ?? null,
      date: c?.date ?? dates.find(Boolean) ?? null,
      time: c?.entry.time ?? null,
      booking: badge === "confirmed" || badge === "booked" ? "booked" : badge === "pending" ? "pending" : null,
      bookingTitle: c?.entry.title ?? null,
      km: km(from, to),
      isReturn,
    };
  };

  const out: TripLeg[] = [];
  const ends = stops.map(end);
  stops.forEach((s, i) => {
    const to = ends[i]!;
    const from = i === 0 ? (home ? homeEnd(home) : null) : ends[i - 1]!;
    if (!from) return;
    out.push(leg(from, to, s.transport, [from.depart, to.arrive], false, s.tripCountryId));
  });

  if (home) {
    const last = ends[ends.length - 1]!;
    const back = homeEnd(home);
    // Every date from the last stay's end on: a flight home can leave the day after check-out.
    const after = last.depart ?? last.arrive;
    const later = [...new Set([...days.map((d) => d.date), ...bookings.map((b) => bookingDate(b.start_at))])].filter((d): d is string => Boolean(d && after && d >= after)).sort();
    const ret = leg(last, back, null, [after, ...later], true, last.tripCountryId, true);
    // Without anything booked or planned, the way home is only a reminder.
    out.push(ret.bookingTitle ? ret : { ...ret, mode: null, time: null, booking: null });
  }
  return out;
}

/** CO₂ per passenger-km in kg, rough averages for estimates. */
export const CO2_KG_PER_PKM: Record<string, number> = { flight: 0.15, train: 0.04, car: 0.17, bus: 0.03, ferry: 0.12, bike: 0, walk: 0, other: 0.1 };
export const FLIGHT_KMH = 800;
export const FLIGHT_OVERHEAD_H = 0.5;
/** An unset leg this long is assumed to be flown; shorter ones driven. */
const ASSUME_FLIGHT_KM = 700;

/** The mode an estimate uses for a leg: its own, or a guess from the distance. */
export const estimateMode = (l: Pick<TripLeg, "mode" | "km">) => (l.mode && CO2_KG_PER_PKM[l.mode] !== undefined ? l.mode : (l.km ?? 0) > ASSUME_FLIGHT_KM ? "flight" : "car");

/** Estimated time in the air for one flown leg, in hours. */
export const flightHours = (kmFlown: number) => kmFlown / FLIGHT_KMH + FLIGHT_OVERHEAD_H;

export type TripTotals = { km: number; flightHours: number; flights: number; co2Kg: number; cities: number; nights: number };

/** Summary of a trip's legs: distance, estimated flight time and CO₂, cities and nights. */
export function tripTotals(legs: TripLeg[]): TripTotals {
  let distance = 0;
  let hours = 0;
  let flights = 0;
  let co2 = 0;
  const stays = new Map<string, number | null>();
  for (const l of legs) {
    if (!l.to.home) stays.set(l.to.key, l.to.nights);
    if (l.km == null) continue;
    distance += l.km;
    const mode = estimateMode(l);
    co2 += l.km * (CO2_KG_PER_PKM[mode] ?? 0);
    if (mode === "flight") {
      flights++;
      hours += flightHours(l.km);
    }
  }
  return { km: Math.round(distance), flightHours: hours, flights, co2Kg: Math.round(co2), cities: stays.size, nights: [...stays.values()].reduce<number>((s, n) => s + (n ?? 0), 0) };
}

/** "18–20 Mar, 2 nights": a stay's dates and length, whichever are known. */
export function stayText(e: Pick<LegEnd, "arrive" | "depart" | "nights">) {
  const parts = [] as string[];
  const dates = fmtRangeCompact(e.arrive, e.depart);
  if (dates) parts.push(dates);
  if (e.nights != null) parts.push(tr("units.nights", { count: e.nights }));
  return parts.join(", ");
}
