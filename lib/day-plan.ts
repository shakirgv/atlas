import { tr } from "@/lib/i18n";
/**
 * One itinerary day as the planner, the calendar and the printout show it: stops and bookings merged into
 * one list (a stop and the booking it describes are one row), numbered in order, each with its kind, its
 * times and where it is on the map. Pure: server, browser and tests.
 */
import type { Booking, ItineraryItem } from "@/lib/types";
import { bookingBadge, bookingDate, isStayBooking, matchStopsToBookings, type BookingBadge } from "@/lib/timeline";
import { bookingKind, isCustomKind, itemKind, ITEM_KIND_META, type ItemKind } from "@/lib/item-icons";
import { haversineKm } from "@/lib/utils";

export type PlanStop = Pick<ItineraryItem, "id" | "day_id" | "title" | "type" | "start_time" | "end_time" | "done" | "order_index" | "place_id" | "notes"> & {
  duration_minutes?: number | null;
  booking_id?: string | null;
  keep_time?: boolean;
  kind?: string | null;
  fixed_time?: boolean;
  travel_mode?: string | null;
  travel_minutes?: number | null;
};

export type PlanBooking = Pick<Booking, "id" | "type" | "title" | "from_label" | "to_label" | "start_at" | "end_at" | "confirmation_no" | "status" | "city_id"> & {
  place_id?: string | null;
};

export type PlanPlace = {
  id: string;
  name: string;
  category: string;
  city_id: string;
  lat: number | null;
  lng: number | null;
  status?: string;
  address?: string | null;
  opening_hours?: string | null;
  visit_minutes?: number | null;
  ticket_price?: number | null;
  cost_estimate?: number | null;
  cost_currency?: string | null;
  must_see?: boolean;
};

export type LatLng = { lat: number; lng: number };

export type PlanEntry = {
  /** The stop's id, or `booking:<id>:<part>` for a booking with no stop of its own. */
  key: string;
  /** Position on the day, 1…n, the same in the list and on the map. */
  number: number;
  stop: PlanStop | null;
  booking: PlanBooking | null;
  /** Which end of the booking this row is: a stay's check-in (start) or check-out (end). */
  part: "start" | "end" | null;
  place: PlanPlace | null;
  kind: ItemKind;
  /** A kind picked by hand that differs from what the place gives. */
  custom: boolean;
  title: string;
  /** "HH:MM" or null. */
  start: string | null;
  end: string | null;
  /** The booking's own time, when the row has a booking. */
  bookingTime: string | null;
  /** The stop's time differs from its booking's and the stop does not say to keep it. */
  timeMismatch: boolean;
  badge: BookingBadge | null;
  /** A booking with no stop: shown, never dragged or edited here. */
  locked: boolean;
};

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const fromMinutes = (m: number) => {
  const v = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
const hhmm = (v: string | null | undefined) => (v && /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : null);
export const bookingClock = (v: string | null | undefined) => (v && v.length >= 16 ? v.slice(11, 16) : null);

/** Minutes a stop lasts: its end time, its own length, or its place's usual visit. Null when nothing says. */
export function stopMinutes(stop: Pick<PlanStop, "start_time" | "end_time" | "duration_minutes">, place?: Pick<PlanPlace, "visit_minutes"> | null): number | null {
  const s = hhmm(stop.start_time);
  const e = hhmm(stop.end_time);
  if (s && e && toMinutes(e) > toMinutes(s)) return toMinutes(e) - toMinutes(s);
  return stop.duration_minutes ?? place?.visit_minutes ?? null;
}

/** "2 h", "45 min", "1 h 30 min". */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return tr("units.durationMinutes", { minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? tr("units.durationHoursMinutes", { hours: h, minutes: m }) : `${h} h`;
}

/** The bookings that show on a date: the ones starting then, and the stays ending then (check-out). */
export function bookingsOnDate<B extends PlanBooking>(bookings: B[], date: string | null): B[] {
  if (!date) return [];
  return bookings.filter((b) => b.status !== "cancelled" && (bookingDate(b.start_at) === date || (isStayBooking(b) && bookingDate(b.end_at) === date)));
}

/**
 * The day's rows, in order. Stops keep the order they were put in; a booking with no stop of its own goes in by
 * its time. A stop matches a booking when they are linked, or when they are the same kind of event (transport or
 * stay) on the same day, on the same route or in the same city, within three hours: see `matchStopsToBookings`.
 */
export function planDay({
  day,
  stops,
  bookings,
  places,
  cityName = () => null,
}: {
  day: { id: string; date: string | null; city_id: string | null };
  stops: PlanStop[];
  bookings: PlanBooking[];
  places: PlanPlace[] | Map<string, PlanPlace>;
  cityName?: (id: string | null) => string | null;
}): PlanEntry[] {
  const placeById = places instanceof Map ? places : new Map(places.map((p) => [p.id, p]));
  const own = stops.filter((s) => s.day_id === day.id).sort((a, b) => a.order_index - b.order_index);
  const onDate = bookingsOnDate(bookings, day.date);
  const matches = matchStopsToBookings(own, onDate, [{ id: day.id, date: day.date, city_id: day.city_id }], cityName);
  const used = new Set([...matches.values()].map((m) => `${m.booking.id}:${m.part}`));

  const entries: Omit<PlanEntry, "number">[] = own.map((s) => {
    const place = s.place_id ? (placeById.get(s.place_id) ?? null) : null;
    const m = matches.get(s.id);
    const own = hhmm(s.start_time);
    if (!m) {
      const minutes = stopMinutes(s, place);
      return {
        key: s.id,
        stop: s,
        booking: null,
        part: null,
        place,
        kind: itemKind(s, place?.category),
        custom: isCustomKind(s, place?.category),
        title: s.title,
        start: own,
        end: hhmm(s.end_time) ?? (own && minutes ? fromMinutes(toMinutes(own) + minutes) : null),
        bookingTime: null,
        timeMismatch: false,
        badge: null,
        locked: false,
      };
    }
    const b = m.booking;
    const bookingTime = bookingClock(m.part === "end" ? b.end_at : b.start_at);
    const start = own ?? bookingTime;
    // A ride ends when it arrives, if it arrives the same day.
    const arrives = m.part === "start" && !isStayBooking(b) && bookingDate(b.end_at) === day.date ? bookingClock(b.end_at) : null;
    const minutes = stopMinutes(s, place);
    return {
      key: s.id,
      stop: s,
      booking: b,
      part: m.part,
      place,
      kind: isCustomKind(s, place?.category) ? itemKind(s, place?.category) : bookingKind(b.type, m.part),
      custom: isCustomKind(s, place?.category),
      title: m.part === "end" ? tr("bookings.checkOutNamed", { title: b.title }) : b.title,
      start,
      end: hhmm(s.end_time) ?? arrives ?? (start && minutes ? fromMinutes(toMinutes(start) + minutes) : null),
      bookingTime,
      timeMismatch: Boolean(own && bookingTime && own !== bookingTime && !s.keep_time),
      badge: bookingBadge(b),
      locked: false,
    };
  });

  // Bookings nothing on the day describes go in by their time, after the stops that come before them.
  for (const b of onDate) {
    const parts: ("start" | "end")[] = [];
    if (bookingDate(b.start_at) === day.date && !used.has(`${b.id}:start`)) parts.push("start");
    if (isStayBooking(b) && bookingDate(b.end_at) === day.date && bookingDate(b.start_at) !== day.date && !used.has(`${b.id}:end`)) parts.push("end");
    for (const part of parts) {
      const time = bookingClock(part === "end" ? b.end_at : b.start_at);
      const arrives = part === "start" && !isStayBooking(b) && bookingDate(b.end_at) === day.date ? bookingClock(b.end_at) : null;
      const entry: Omit<PlanEntry, "number"> = {
        key: `booking:${b.id}:${part}`,
        stop: null,
        booking: b,
        part,
        place: b.place_id ? (placeById.get(b.place_id) ?? null) : null,
        kind: bookingKind(b.type, part),
        custom: false,
        title: part === "end" ? tr("bookings.checkOutNamed", { title: b.title }) : b.title,
        start: time,
        end: arrives,
        bookingTime: time,
        timeMismatch: false,
        badge: bookingBadge(b),
        locked: true,
      };
      insertByTime(entries, entry);
    }
  }
  return entries.map((e, i) => ({ ...e, number: i + 1 }));
}

/** Puts a timed row before the first row that starts later; an untimed one at the top (all day). */
function insertByTime(list: Omit<PlanEntry, "number">[], entry: Omit<PlanEntry, "number">) {
  if (!entry.start) {
    list.unshift(entry);
    return;
  }
  let carried: string | null = null;
  for (let i = 0; i < list.length; i++) {
    carried = list[i]!.start ?? carried;
    if (carried && carried > entry.start!) {
      list.splice(i, 0, entry);
      return;
    }
  }
  list.push(entry);
}

/** The kinds used on a day, in order of first use, for the map's legend. */
export function legendKinds(entries: Pick<PlanEntry, "kind">[]): { kind: ItemKind; label: string; color: string }[] {
  const seen = new Set<ItemKind>();
  const out: { kind: ItemKind; label: string; color: string }[] = [];
  for (const e of entries) {
    if (seen.has(e.kind)) continue;
    seen.add(e.kind);
    out.push({ kind: e.kind, label: ITEM_KIND_META[e.kind].label, color: ITEM_KIND_META[e.kind].color });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Where each row is                                                   */
/* ------------------------------------------------------------------ */

export type GeoQuery = { key: string; q: string; near: LatLng | null };
export type PlanCity = { id: string; name: string; lat: number | null; lng: number | null; arrive_date?: string | null; transport_from?: string | null; transport_to?: string | null };

export type EntryLocation = {
  /** Where the row's pin goes; null for a row with no location. */
  pin: LatLng | null;
  /** Where the way in ends and the way out starts: a ride's departure and arrival, else the pin. */
  from: LatLng | null;
  to: LatLng | null;
};

const TRANSPORT = new Set<ItemKind>(["flight", "train", "bus", "ferry"]);
const STAY = new Set<ItemKind>(["checkin", "checkout"]);
/** A ride's end this close to a city of the day is in that city. */
const NEAR_CITY_KM = 80;

const SUFFIX: Partial<Record<ItemKind, { add: string; has: RegExp }>> = {
  flight: { add: "airport", has: /airport|aeroport/i },
  train: { add: "railway station", has: /station|vokzal|terminal/i },
  bus: { add: "bus station", has: /station|terminal/i },
  ferry: { add: "ferry terminal", has: /port|terminal|pier/i },
};

export const geoKey = (q: string, near: LatLng | null) => `${q.trim().toLowerCase()}@${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : "-"}`;

function rideQuery(label: string | null | undefined, kind: ItemKind): GeoQuery | null {
  const text = label?.trim();
  if (!text) return null;
  const s = SUFFIX[kind];
  const q = s && !s.has.test(text) ? `${text} ${s.add}` : text;
  return { key: geoKey(q, null), q, near: null };
}

/** "Flight Baku → Moscow (VKO)" gives Baku and Moscow (VKO). */
export function routeInTitle(title: string): { from: string; to: string } | null {
  const m = /([^→]+?)\s*(?:→|->)\s*(.+)$/.exec(title);
  if (!m) return null;
  const strip = (v: string) => v.replace(/^\s*(\d{1,2}[:.]\d{2})?\s*(flight|train|bus|ferry|fly|drive|transfer)?\s*/i, "").trim();
  const from = strip(m[1]!);
  const to = m[2]!.trim();
  return from && to ? { from, to } : null;
}

export type LocateContext = {
  date: string | null;
  /** The day's city, and on a travel day the other one too. */
  cities: PlanCity[];
  /** A stay place in the day's city, when the city has one: where the night is spent without a booking. */
  stayPlace?: PlanPlace | null;
  places: Map<string, PlanPlace>;
  geocoded: Map<string, LatLng | null>;
};

const point = (p: { lat: number | null; lng: number | null } | null | undefined): LatLng | null => (p && p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null);

function rideLabels(e: PlanEntry, ctx: LocateContext): { from: string | null; to: string | null } {
  if (e.booking && !isStayBooking(e.booking)) return { from: e.booking.from_label, to: e.booking.to_label };
  const fromTitle = routeInTitle(e.title);
  if (fromTitle) return fromTitle;
  // The leg into the day's city, on the day it arrives.
  const city = ctx.cities.find((c) => c.arrive_date && c.arrive_date === ctx.date && (c.transport_from || c.transport_to));
  return { from: city?.transport_from ?? null, to: city?.transport_to ?? null };
}

/** What has to be looked up before every row can be placed: airports, stations, a hotel's address. */
export function geoQueries(entries: PlanEntry[], ctx: Omit<LocateContext, "geocoded">): GeoQuery[] {
  const out = new Map<string, GeoQuery>();
  const near = point(ctx.cities[0]);
  for (const e of entries) {
    if (point(e.place)) continue;
    if (STAY.has(e.kind)) {
      if (e.booking?.place_id && point(ctx.places.get(e.booking.place_id))) continue;
      const address = e.booking?.to_label?.trim();
      if (address) out.set(geoKey(address, near), { key: geoKey(address, near), q: address, near });
      continue;
    }
    if (TRANSPORT.has(e.kind)) {
      const { from, to } = rideLabels(e, { ...ctx, geocoded: new Map() });
      for (const q of [rideQuery(from, e.kind), rideQuery(to, e.kind)]) if (q) out.set(q.key, q);
    }
  }
  return [...out.values()];
}

const nearDay = (p: LatLng | null, cities: PlanCity[]) => Boolean(p && cities.some((c) => point(c) && haversineKm(p, point(c)!) <= NEAR_CITY_KM));

/** Where a row is. A ride is pinned where it leaves when that is in a city of the day, else where it arrives. */
export function locateEntry(e: PlanEntry, ctx: LocateContext): EntryLocation {
  const own = point(e.place);
  if (own) return { pin: own, from: own, to: own };
  if (STAY.has(e.kind)) {
    const near = point(ctx.cities[0]);
    const fromBooking = e.booking?.place_id ? point(ctx.places.get(e.booking.place_id)) : null;
    const address = e.booking?.to_label?.trim();
    const p = fromBooking ?? (address ? (ctx.geocoded.get(geoKey(address, near)) ?? null) : null) ?? point(ctx.stayPlace);
    return { pin: p, from: p, to: p };
  }
  if (TRANSPORT.has(e.kind)) {
    const { from, to } = rideLabels(e, ctx);
    const fq = rideQuery(from, e.kind);
    const tq = rideQuery(to, e.kind);
    const a = fq ? (ctx.geocoded.get(fq.key) ?? null) : null;
    const b = tq ? (ctx.geocoded.get(tq.key) ?? null) : null;
    const pin = nearDay(a, ctx.cities) ? a : nearDay(b, ctx.cities) ? b : null;
    return { pin, from: a ?? pin, to: b ?? pin };
  }
  return { pin: null, from: null, to: null };
}

/** Where a stay booking is: its own place, else its address once looked up. */
export function stayQuery(b: Pick<PlanBooking, "to_label" | "place_id">, ctx: Pick<LocateContext, "cities" | "places">): GeoQuery | null {
  if (b.place_id && point(ctx.places.get(b.place_id))) return null;
  const address = b.to_label?.trim();
  if (!address) return null;
  const near = point(ctx.cities[0]);
  return { key: geoKey(address, near), q: address, near };
}

export function stayPoint(b: Pick<PlanBooking, "to_label" | "place_id">, ctx: LocateContext): LatLng | null {
  const own = b.place_id ? point(ctx.places.get(b.place_id)) : null;
  if (own) return own;
  const q = stayQuery(b, ctx);
  return q ? (ctx.geocoded.get(q.key) ?? null) : null;
}

/** The stay place of a city to fall back on: a planned or visited one with a pin first. */
export function cityStayPlace<P extends PlanPlace>(places: P[], cityId: string | null): P | null {
  if (!cityId) return null;
  const stays = places.filter((p) => p.city_id === cityId && p.category === "stay" && p.lat != null && p.lng != null);
  return stays.find((p) => p.status === "planned" || p.status === "visited") ?? stays[0] ?? null;
}
