import { tr } from "@/lib/i18n";
/**
 * The flight log (Bookings → Flights): one row per flight in `flights` (032_flights.sql). A flight booking has
 * exactly one row, matched by booking id; the booking owns the route, times, airline, number and seat, and the
 * row adds what only the log has (aircraft, seat position, cabin, reason, notes). Flights without a booking are
 * added by hand or imported from CSV. Pure: server, browser and tests.
 */
import { z } from "zod";
import type { Airport } from "@/lib/airports";
import { codeInLabel } from "@/lib/airports";
import type { AirlineInfo } from "@/lib/airline-data";
import { formatFlightNumber, parseFlightNumber } from "@/lib/airline-data";
import { extrasOf, splitCarrier, type Endpoint } from "@/lib/booking-model";
import { spanMinutes, utcOf } from "@/lib/booking-time";
import { distanceKm } from "@/lib/geo";
import { EARTH_CIRCUMFERENCE_KM, FLIGHT_OVERHEAD_H, FLIGHT_SPEED_KMH } from "@/lib/stats";
import type { Booking, Row } from "@/lib/types";

export type FlightRow = Row<"flights">;
/** Everything but the row's own id and bookkeeping. */
export type FlightFields = Omit<FlightRow, "id" | "user_id" | "created_at" | "updated_at">;

export const SEAT_POSITIONS = ["window", "middle", "aisle"] as const;
export type SeatPosition = (typeof SEAT_POSITIONS)[number];
export const CABINS = ["economy", "premium", "business", "first"] as const;
export type Cabin = (typeof CABINS)[number];
export const FLIGHT_REASONS = ["leisure", "study", "work", "other"] as const;
export type FlightReason = (typeof FLIGHT_REASONS)[number];
export const FLIGHT_STATUSES = ["upcoming", "completed", "cancelled"] as const;
export type FlightStatus = (typeof FLIGHT_STATUSES)[number];

export const SEAT_POSITION_LABEL: Record<SeatPosition, string> = { get window() { return tr("bookings.flights.seatPosition.window"); }, get middle() { return tr("bookings.flights.seatPosition.middle"); }, get aisle() { return tr("bookings.flights.seatPosition.aisle"); } };
export const CABIN_LABEL: Record<Cabin, string> = { get economy() { return tr("bookings.flights.cabin.economy"); }, get premium() { return tr("bookings.flights.cabin.premium"); }, get business() { return tr("bookings.flights.cabin.business"); }, get first() { return tr("bookings.flights.cabin.first"); } };
export const REASON_LABEL: Record<FlightReason, string> = { get leisure() { return tr("bookings.flights.reason.leisure"); }, get study() { return tr("bookings.flights.reason.study"); }, get work() { return tr("bookings.flights.reason.work"); }, get other() { return tr("bookings.flights.reason.other"); } };
export const FLIGHT_STATUS_LABEL: Record<FlightStatus, string> = { get upcoming() { return tr("bookings.flights.status.upcoming"); }, get completed() { return tr("bookings.flights.status.completed"); }, get cancelled() { return tr("bookings.flights.status.cancelled"); } };

/** Suggestions for the free-text aircraft field. */
export const AIRCRAFT_SUGGESTIONS = ["A320", "A321", "B737-800", "B737 MAX 8", "B787-8", "B787-9", "A330", "A350", "E190"] as const;

/** The columns a booking owns: a sync writes only these, so what I add in the log is never overwritten. */
export const BOOKING_OWNED = [
  "trip_id",
  "source",
  "date",
  "airline_code",
  "airline_name",
  "flight_number",
  "from_code",
  "from_name",
  "from_city",
  "from_country",
  "from_lat",
  "from_lng",
  "from_tz",
  "to_code",
  "to_name",
  "to_city",
  "to_country",
  "to_lat",
  "to_lng",
  "to_tz",
  "dep_local",
  "arr_local",
  "seat",
  "status",
] as const satisfies readonly (keyof FlightFields)[];
export type BookingOwned = Pick<FlightFields, (typeof BOOKING_OWNED)[number]> & { booking_id: string };

export type FlightLookups = {
  airport: (code: string | null | undefined) => Airport | null;
  airline: (code: string | null | undefined) => AirlineInfo | null;
  airlineByName?: (name: string | null | undefined) => AirlineInfo | null;
};

const timed = (v: string | null | undefined): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v));
const clip = (v: string | null | undefined, max: number) => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};
const country = (c: string | null | undefined) => (c && /^[A-Z]{2}$/i.test(c) ? c.toUpperCase() : null);

type End = { code: string | null; name: string | null; city: string | null; country: string | null; lat: number | null; lng: number | null; tz: string | null };

/** One end of a flight: the booking's endpoint, filled in from the airport dataset by its code. */
function endOf(ep: Endpoint | null | undefined, label: string | null | undefined, lk: FlightLookups): End {
  const code = (ep?.code && /^[A-Z]{3}$/i.test(ep.code) ? ep.code.toUpperCase() : null) ?? codeInLabel(label);
  const ap = code ? lk.airport(code) : null;
  return {
    code: code ?? null,
    name: clip(ep?.name ?? ap?.name ?? (code ? null : label), 200),
    city: clip(ep?.city ?? ap?.city, 120),
    country: country(ep?.country ?? ap?.country),
    lat: ep?.lat ?? ap?.lat ?? null,
    lng: ep?.lng ?? ap?.lng ?? null,
    tz: ep?.tz ?? ap?.tz ?? null,
  };
}

/** Upcoming until its arrival (else departure, else the end of its day) has passed; then completed. */
export function timeStatus(f: Pick<FlightFields, "date" | "dep_local" | "arr_local" | "from_tz" | "to_tz">, now: Date): "upcoming" | "completed" {
  const end = timed(f.arr_local) ? utcOf(f.arr_local, f.to_tz) : timed(f.dep_local) ? utcOf(f.dep_local, f.from_tz) : utcOf(`${f.date}T23:59`, f.from_tz);
  return end && end.getTime() <= now.getTime() ? "completed" : "upcoming";
}

/** The status shown: cancelled stays cancelled; otherwise it follows the clock. */
export const effectiveStatus = (f: Pick<FlightFields, "status" | "date" | "dep_local" | "arr_local" | "from_tz" | "to_tz">, now: Date): FlightStatus =>
  f.status === "cancelled" ? "cancelled" : timeStatus(f, now);

/**
 * The log fields a flight booking gives, or null when it isn't a flight or has no date yet. Zones are the
 * booking's own (from its endpoints), so the duration is computed in UTC across time zones.
 */
export function flightFromBooking(b: Booking, zones: { start: string | null; end: string | null } | null, lk: FlightLookups, now: Date): BookingOwned | null {
  if (b.type !== "flight") return null;
  const date = (b.start_at ?? b.end_at ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const x = extrasOf(b);
  const d = x.details;
  const split = splitCarrier(b.title);
  const num = parseFlightNumber(d.number) ?? parseFlightNumber(split.number);
  const carrier = d.carrier ?? split.carrier;
  const airline = (num ? lk.airline(num.code) : null) ?? lk.airlineByName?.(carrier) ?? null;
  const from = endOf(d.from, b.from_label, lk);
  const to = endOf(d.to, b.to_label, lk);
  const fields: BookingOwned = {
    booking_id: b.id,
    trip_id: b.trip_id,
    source: "booking",
    date,
    airline_code: num?.code ?? airline?.code ?? null,
    airline_name: clip(airline?.name ?? carrier, 120),
    flight_number: num ? `${num.code} ${num.number}` : clip(d.number, 12),
    from_code: from.code,
    from_name: from.name,
    from_city: from.city,
    from_country: from.country,
    from_lat: from.lat,
    from_lng: from.lng,
    from_tz: zones?.start ?? x.startTz ?? from.tz,
    to_code: to.code,
    to_name: to.name,
    to_city: to.city,
    to_country: to.country,
    to_lat: to.lat,
    to_lng: to.lng,
    to_tz: zones?.end ?? x.endTz ?? to.tz,
    dep_local: timed(b.start_at) ? b.start_at.slice(0, 16) : null,
    arr_local: timed(b.end_at) ? b.end_at.slice(0, 16) : null,
    seat: clip(d.seat, 12),
    status: "upcoming",
  };
  fields.status = b.status === "cancelled" ? "cancelled" : timeStatus(fields, now);
  return fields;
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-6);

/** Whether the stored row already holds what the booking says. */
export const inSync = (row: Partial<FlightRow> | undefined, want: BookingOwned) => Boolean(row) && BOOKING_OWNED.every((k) => same(row![k], want[k]));

/**
 * What a sync must write: one upsert per flight booking whose row is missing or out of date (matched by booking
 * id, so editing a booking never adds a second flight), and the rows to delete because their booking is no
 * longer a flight. Rows of deleted bookings go with them (on delete cascade).
 */
export function planBookingSync(bookings: Booking[], rows: Pick<FlightRow, "id" | "booking_id">[] & Partial<FlightRow>[], derive: (b: Booking) => BookingOwned | null) {
  const byBooking = new Map<string, Partial<FlightRow>>();
  for (const r of rows) if (r.booking_id && !byBooking.has(r.booking_id)) byBooking.set(r.booking_id, r);
  const upserts: BookingOwned[] = [];
  const keep = new Set<string>();
  for (const b of bookings) {
    const want = derive(b);
    if (!want) continue;
    keep.add(b.id);
    if (!inSync(byBooking.get(b.id), want)) upserts.push(want);
  }
  const bookingIds = new Set(bookings.map((b) => b.id));
  // A booking I can see that is no longer a flight (or lost its date): its row goes.
  const remove = rows.filter((r) => r.booking_id && bookingIds.has(r.booking_id) && !keep.has(r.booking_id)).map((r) => r.id!);
  return { upserts, remove };
}

/** One row per booking even if the database somehow returned two (the oldest wins); manual rows as they are. */
export function uniqueFlights<T extends Pick<FlightRow, "booking_id" | "created_at">>(rows: T[]): T[] {
  const seen = new Map<string, T>();
  const out: T[] = [];
  for (const r of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (!r.booking_id) out.push(r);
    else if (!seen.has(r.booking_id)) {
      seen.set(r.booking_id, r);
      out.push(r);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ view */

export type FlightView = FlightRow & {
  /** Scheduled block time, from the local times converted to UTC; null without both times. */
  minutes: number | null;
  /** Great-circle km between the airports; null without coordinates. */
  km: number | null;
  shown: FlightStatus;
  /** Undirected: GYD–VKO and VKO–GYD are one route. */
  route: string | null;
  /** Local departure hour (0–23), for night flights. */
  depHour: number | null;
};

/** Minutes in the air across time zones; null when a time is missing or the times are backwards. */
export function flightMinutes(f: Pick<FlightFields, "dep_local" | "arr_local" | "from_tz" | "to_tz">): number | null {
  const m = spanMinutes(f.dep_local, f.from_tz, f.arr_local, f.to_tz);
  return m != null && m > 0 ? m : null;
}

/** Great-circle km between the two airports, rounded; null without both coordinates. */
export function flightKm(f: Pick<FlightFields, "from_lat" | "from_lng" | "to_lat" | "to_lng">): number | null {
  if (f.from_lat == null || f.from_lng == null || f.to_lat == null || f.to_lng == null) return null;
  return Math.round(distanceKm({ lat: f.from_lat, lng: f.from_lng }, { lat: f.to_lat, lng: f.to_lng }));
}

const endKey = (code: string | null, city: string | null) => code ?? (city ? city.toLowerCase() : null);
export function routeKey(f: Pick<FlightFields, "from_code" | "to_code" | "from_city" | "to_city">): string | null {
  const a = endKey(f.from_code, f.from_city);
  const b = endKey(f.to_code, f.to_city);
  return a && b ? [a, b].sort().join("–") : null;
}

export function viewFlight(row: FlightRow, now: Date): FlightView {
  return {
    ...row,
    minutes: flightMinutes(row),
    km: flightKm(row),
    shown: effectiveStatus(row, now),
    route: routeKey(row),
    depHour: timed(row.dep_local) ? Number(row.dep_local.slice(11, 13)) : null,
  };
}

/** Minutes in the air for totals: the scheduled time, else the stats page's estimate from the distance. */
export const airMinutes = (f: Pick<FlightView, "minutes" | "km">) => f.minutes ?? (f.km ? Math.round((f.km / FLIGHT_SPEED_KMH + FLIGHT_OVERHEAD_H) * 60) : 0);

/** "GYD → VKO", "Baku → Moscow". */
export const routeLabel = (f: Pick<FlightFields, "from_code" | "to_code" | "from_city" | "to_city">) => `${f.from_code ?? f.from_city ?? "?"} → ${f.to_code ?? f.to_city ?? "?"}`;

/** Departed between 00:00 and 04:59 local time. */
export const isNightFlight = (f: Pick<FlightView, "depHour">) => f.depHour != null && f.depHour < 5;

/* ----------------------------------------------------------------- stats */

export type FlightStatsOptions = { year: number | "all"; includeUpcoming: boolean };

export type FlightTotals = {
  flights: number;
  km: number;
  laps: number;
  minutes: number;
  airports: number;
  airlines: number;
  countries: number;
  longest: FlightView | null;
  topRoute: { route: string; label: string; count: number } | null;
  topAirline: { code: string | null; name: string; count: number } | null;
  /** Shares of flights with a known seat position, 0..100; null when none is known. */
  seat: { window: number; aisle: number; middle: number; known: number } | null;
};

/** The flights the totals count: not cancelled, completed (and upcoming when asked), in the year. */
export function countedFlights(list: FlightView[], opts: FlightStatsOptions): FlightView[] {
  return list.filter((f) => f.shown !== "cancelled" && (opts.includeUpcoming || f.shown === "completed") && (opts.year === "all" || f.date.startsWith(String(opts.year))));
}

export function flightTotals(list: FlightView[], opts: FlightStatsOptions): FlightTotals {
  const fl = countedFlights(list, opts);
  const airports = new Set<string>();
  const countries = new Set<string>();
  const airlines = new Map<string, { code: string | null; name: string; count: number }>();
  const routes = new Map<string, { label: string; count: number }>();
  let km = 0;
  let minutes = 0;
  let longest: FlightView | null = null;
  const seats = { window: 0, aisle: 0, middle: 0 };
  for (const f of fl) {
    km += f.km ?? 0;
    minutes += airMinutes(f);
    for (const a of [endKey(f.from_code, f.from_city), endKey(f.to_code, f.to_city)]) if (a) airports.add(a);
    for (const c of [f.from_country, f.to_country]) if (c) countries.add(c);
    const al = f.airline_code ?? f.airline_name?.trim().toLowerCase();
    if (al) {
      const cur = airlines.get(al) ?? { code: f.airline_code, name: f.airline_name ?? f.airline_code ?? "", count: 0 };
      cur.count++;
      airlines.set(al, cur);
    }
    if (f.route) {
      const cur = routes.get(f.route) ?? { label: f.route, count: 0 };
      cur.count++;
      routes.set(f.route, cur);
    }
    if ((f.km ?? 0) > (longest?.km ?? 0)) longest = f;
    if (f.seat_position && f.seat_position in seats) seats[f.seat_position as SeatPosition]++;
  }
  const top = <T extends { count: number }>(m: Map<string, T>) => [...m.entries()].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))[0] ?? null;
  const r = top(routes);
  const a = top(airlines);
  const known = seats.window + seats.aisle + seats.middle;
  const pct = (n: number) => Math.round((n / known) * 100);
  return {
    flights: fl.length,
    km,
    laps: km / EARTH_CIRCUMFERENCE_KM,
    minutes,
    airports: airports.size,
    airlines: airlines.size,
    countries: countries.size,
    longest,
    topRoute: r ? { route: r[0], label: r[1].label, count: r[1].count } : null,
    topAirline: a ? a[1] : null,
    seat: known ? { window: pct(seats.window), aisle: pct(seats.aisle), middle: pct(seats.middle), known } : null,
  };
}

/** Years with a flight, newest first. */
export const flightYears = (list: Pick<FlightRow, "date">[]) => [...new Set(list.map((f) => Number(f.date.slice(0, 4))))].sort((a, b) => b - a);

/** Routes for the map: each undirected route once, with how many times it was flown. */
export function mapRoutes(list: FlightView[]) {
  const m = new Map<string, { route: string; from: { lat: number; lng: number }; to: { lat: number; lng: number }; count: number; ids: string[] }>();
  for (const f of list) {
    if (!f.route || f.from_lat == null || f.from_lng == null || f.to_lat == null || f.to_lng == null) continue;
    const cur = m.get(f.route) ?? { route: f.route, from: { lat: f.from_lat, lng: f.from_lng }, to: { lat: f.to_lat, lng: f.to_lng }, count: 0, ids: [] };
    cur.count++;
    cur.ids.push(f.id);
    m.set(f.route, cur);
  }
  return [...m.values()];
}

/** Airports for the map, with how many times each was used (a departure or an arrival). */
export function mapAirports(list: FlightView[]) {
  const m = new Map<string, { key: string; code: string | null; city: string | null; lat: number; lng: number; visits: number; ids: string[] }>();
  for (const f of list)
    for (const e of [
      { code: f.from_code, city: f.from_city, lat: f.from_lat, lng: f.from_lng },
      { code: f.to_code, city: f.to_city, lat: f.to_lat, lng: f.to_lng },
    ]) {
      const key = endKey(e.code, e.city);
      if (!key || e.lat == null || e.lng == null) continue;
      const cur = m.get(key) ?? { key, code: e.code, city: e.city, lat: e.lat, lng: e.lng, visits: 0, ids: [] };
      cur.visits++;
      if (!cur.ids.includes(f.id)) cur.ids.push(f.id);
      m.set(key, cur);
    }
  return [...m.values()];
}

/* -------------------------------------------------------------- manual */

const nullable = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim() : null));
const localTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .nullish()
  .transform((v) => v ?? null);
const endSchema = {
  code: z
    .string()
    .regex(/^[A-Za-z]{3}$/)
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  name: nullable(200),
  city: nullable(120),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  lat: z.number().min(-90).max(90).nullish().transform((v) => v ?? null),
  lng: z.number().min(-180).max(180).nullish().transform((v) => v ?? null),
  tz: nullable(64),
};

/** The extra fields of any flight: what the log adds on top of a booking. */
export const flightExtrasSchema = z.object({
  aircraft: nullable(60),
  seat_position: z.enum(SEAT_POSITIONS).nullish().transform((v) => v ?? null),
  cabin: z.enum(CABINS).nullish().transform((v) => v ?? null),
  reason: z.enum(FLIGHT_REASONS).nullish().transform((v) => v ?? null),
  notes: nullable(2000),
});
export type FlightExtras = z.infer<typeof flightExtrasSchema>;

/** A flight without a booking: every field. */
export const manualFlightSchema = flightExtrasSchema.extend({
  trip_id: z.uuid().nullish().transform((v) => v ?? null),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") }),
  airline_code: z
    .string()
    .regex(/^[A-Za-z0-9]{2,3}$/)
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  airline_name: nullable(120),
  flight_number: nullable(12),
  from: z.object(endSchema),
  to: z.object(endSchema),
  dep_local: localTime,
  arr_local: localTime,
  seat: nullable(12),
  status: z.enum(FLIGHT_STATUSES).default("upcoming"),
});
export type ManualFlightInput = z.input<typeof manualFlightSchema>;

/** The columns a manual flight writes. */
export function manualFlightRow(input: z.output<typeof manualFlightSchema>, source: "manual" | "import" = "manual"): FlightFields {
  const { from, to, ...rest } = input;
  return {
    ...rest,
    booking_id: null,
    source,
    flight_number: rest.flight_number ? formatFlightNumber(rest.airline_code, rest.flight_number) : null,
    from_code: from.code,
    from_name: from.name,
    from_city: from.city,
    from_country: from.country,
    from_lat: from.lat,
    from_lng: from.lng,
    from_tz: from.tz,
    to_code: to.code,
    to_name: to.name,
    to_city: to.city,
    to_country: to.country,
    to_lat: to.lat,
    to_lng: to.lng,
    to_tz: to.tz,
    // "completed" is never stored by hand: it follows the clock. Only "cancelled" sticks.
    status: rest.status === "cancelled" ? "cancelled" : "upcoming",
  };
}

/* ----------------------------------------------------------- duplicates */

const normNumber = (n: string | null | undefined) => (n ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The keys a flight is the same as another by: date + flight number, and date + route (one direction). */
export function duplicateKeys(f: Pick<FlightFields, "date" | "flight_number" | "from_code" | "to_code" | "from_city" | "to_city">): string[] {
  const keys: string[] = [];
  const n = normNumber(f.flight_number);
  if (n) keys.push(`n|${f.date}|${n}`);
  const a = endKey(f.from_code, f.from_city);
  const b = endKey(f.to_code, f.to_city);
  if (a && b) keys.push(`r|${f.date}|${a}|${b}`);
  return keys;
}

/** Splits incoming flights into new ones and duplicates (of the log, or of an earlier row of the same file). */
export function skipDuplicates<T extends Parameters<typeof duplicateKeys>[0]>(incoming: T[], existing: Parameters<typeof duplicateKeys>[0][]): { fresh: T[]; duplicates: T[] } {
  const seen = new Set(existing.flatMap(duplicateKeys));
  const fresh: T[] = [];
  const duplicates: T[] = [];
  for (const f of incoming) {
    const keys = duplicateKeys(f);
    if (keys.some((k) => seen.has(k))) duplicates.push(f);
    else {
      fresh.push(f);
      for (const k of keys) seen.add(k);
    }
  }
  return { fresh, duplicates };
}

/* ------------------------------------------------------------------ CSV */

export const CSV_FIELDS = ["date", "flight_number", "airline", "from", "to", "departure", "arrival", "aircraft", "seat", "seat_position", "cabin", "reason", "notes"] as const;
export type CsvField = (typeof CSV_FIELDS)[number];
export const CSV_FIELD_LABEL: Record<CsvField, string> = {
  get date() { return tr("bookings.flights.import.fields.date"); },
  get flight_number() { return tr("bookings.flights.import.fields.flight_number"); },
  get airline() { return tr("bookings.flights.import.fields.airline"); },
  get from() { return tr("bookings.flights.import.fields.from"); },
  get to() { return tr("bookings.flights.import.fields.to"); },
  get departure() { return tr("bookings.flights.import.fields.departure"); },
  get arrival() { return tr("bookings.flights.import.fields.arrival"); },
  get aircraft() { return tr("bookings.flights.import.fields.aircraft"); },
  get seat() { return tr("bookings.flights.import.fields.seat"); },
  get seat_position() { return tr("bookings.flights.import.fields.seat_position"); },
  get cabin() { return tr("bookings.flights.import.fields.cabin"); },
  get reason() { return tr("bookings.flights.detail.reason"); },
  get notes() { return tr("bookings.flights.import.fields.notes"); },
};

const SYNONYMS: Record<CsvField, string[]> = {
  date: ["date", "flight date", "day"],
  flight_number: ["flight number", "flight no", "flight", "flight #", "number", "flightnumber"],
  airline: ["airline", "carrier", "operator"],
  from: ["from", "origin", "departure airport", "dep airport", "from airport"],
  to: ["to", "destination", "arrival airport", "arr airport", "to airport"],
  departure: ["departure", "departure time", "dep time", "dep", "std", "departs"],
  arrival: ["arrival", "arrival time", "arr time", "arr", "sta", "arrives"],
  aircraft: ["aircraft", "aircraft type", "plane", "equipment", "type"],
  seat: ["seat", "seat number"],
  seat_position: ["seat position", "seat type", "position"],
  cabin: ["cabin", "class", "travel class", "fare class"],
  reason: ["reason", "purpose"],
  notes: ["notes", "note", "comment", "comments"],
};

export type CsvMapping = Partial<Record<CsvField, number>>;

/** Which column holds which field, guessed from the header row. */
export function guessMapping(headers: string[]): CsvMapping {
  const norm = headers.map((h) => h.trim().toLowerCase().replace(/[_\s]+/g, " "));
  const out: CsvMapping = {};
  const used = new Set<number>();
  for (const field of CSV_FIELDS) {
    const i = norm.findIndex((h, idx) => !used.has(idx) && SYNONYMS[field].includes(h));
    if (i >= 0) {
      out[field] = i;
      used.add(i);
    }
  }
  return out;
}

/** "2027-02-14", "14.02.2027", "14/02/2027" → "2027-02-14"; null otherwise. */
export function parseCsvDate(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return null;
}

/** "08:05", "8:05", "2027-02-14 08:05", "2027-02-14T08:05" → a local time on that day (or its own date). */
export function parseCsvTime(raw: string | null | undefined, date: string): string | null {
  const t = (raw ?? "").trim();
  if (!t) return null;
  const day = parseCsvDate(t) ?? date;
  const m = t.match(/(\d{1,2}):(\d{2})(?!.*\d{1,2}:\d{2})/);
  return m && Number(m[1]) < 24 ? `${day}T${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

const pick = <T extends string>(raw: string | undefined, values: readonly T[]): T | null => {
  const t = (raw ?? "").trim().toLowerCase();
  if (!t) return null;
  if (t.startsWith("premium")) return (values as readonly string[]).includes("premium") ? ("premium" as T) : null;
  return values.find((v) => v === t || v.startsWith(t) || t.startsWith(v)) ?? null;
};

export type CsvFlight = FlightFields & { line: number };
export type CsvParse = { flights: CsvFlight[]; errors: { line: number; message: string }[] };

/** CSV rows (after the header) → flights, with the airports and airlines filled in from the datasets. */
export function flightsFromCsv(records: string[][], mapping: CsvMapping, lk: FlightLookups): CsvParse {
  const flights: CsvFlight[] = [];
  const errors: { line: number; message: string }[] = [];
  records.forEach((rec, i) => {
    const line = i + 2;
    const get = (f: CsvField) => (mapping[f] != null ? (rec[mapping[f]!] ?? "").trim() : "");
    if (rec.every((c) => !c.trim())) return;
    const date = parseCsvDate(get("date"));
    if (!date) return void errors.push({ line, message: tr("bookings.flights.import.badDate") });
    const fromCode = get("from").toUpperCase().match(/\b[A-Z]{3}\b/)?.[0] ?? null;
    const toCode = get("to").toUpperCase().match(/\b[A-Z]{3}\b/)?.[0] ?? null;
    const from = fromCode ? lk.airport(fromCode) : null;
    const to = toCode ? lk.airport(toCode) : null;
    if (!from || !to) return void errors.push({ line, message: tr("bookings.flights.import.unknownAirport", { code: !from ? get("from") || "(empty)" : get("to") || "(empty)" }) });
    const num = parseFlightNumber(get("flight_number"));
    const airline = (num ? lk.airline(num.code) : null) ?? lk.airlineByName?.(get("airline")) ?? null;
    const dep = parseCsvTime(get("departure"), date);
    flights.push({
      line,
      booking_id: null,
      trip_id: null,
      source: "import",
      date,
      airline_code: num?.code ?? airline?.code ?? null,
      airline_name: clip(airline?.name ?? get("airline"), 120),
      flight_number: num ? `${num.code} ${num.number}` : clip(get("flight_number"), 12),
      from_code: from.code,
      from_name: from.name,
      from_city: from.city || null,
      from_country: country(from.country),
      from_lat: from.lat,
      from_lng: from.lng,
      from_tz: from.tz,
      to_code: to.code,
      to_name: to.name,
      to_city: to.city || null,
      to_country: country(to.country),
      to_lat: to.lat,
      to_lng: to.lng,
      to_tz: to.tz,
      dep_local: dep,
      arr_local: parseCsvTime(get("arrival"), date),
      aircraft: clip(get("aircraft"), 60),
      seat: clip(get("seat"), 12),
      seat_position: pick(get("seat_position"), SEAT_POSITIONS),
      cabin: pick(get("cabin"), CABINS),
      reason: pick(get("reason"), FLIGHT_REASONS),
      notes: clip(get("notes"), 2000),
      status: "upcoming",
    });
  });
  return { flights, errors };
}

/** The log as CSV, in the same columns the import reads. */
export function flightsCsvRows(list: FlightView[]): string[][] {
  return [
    ["date", "flight_number", "airline", "from", "to", "departure", "arrival", "duration_min", "distance_km", "aircraft", "seat", "seat_position", "cabin", "reason", "status", "notes"],
    ...list.map((f) => [
      f.date,
      f.flight_number ?? "",
      f.airline_name ?? f.airline_code ?? "",
      f.from_code ?? f.from_city ?? "",
      f.to_code ?? f.to_city ?? "",
      f.dep_local?.replace("T", " ") ?? "",
      f.arr_local?.replace("T", " ") ?? "",
      f.minutes != null ? String(f.minutes) : "",
      f.km != null ? String(f.km) : "",
      f.aircraft ?? "",
      f.seat ?? "",
      f.seat_position ?? "",
      f.cabin ?? "",
      f.reason ?? "",
      f.shown,
      f.notes ?? "",
    ]),
  ];
}
