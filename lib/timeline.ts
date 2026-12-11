import { tr } from "@/lib/i18n";
import { normalizeName } from "@/lib/normalize-name";
import type { Booking, ItineraryDay, ItineraryItem } from "@/lib/types";

/**
 * One timeline per date, built from itinerary stops and bookings together. A stop and a booking that
 * describe the same event show once, with the booking's details. Pure, so any page can use it.
 */

export type TimelineStop = Pick<ItineraryItem, "id" | "day_id" | "title" | "type" | "start_time" | "done" | "order_index"> & { booking_id?: string | null };
export type TimelineBooking = Pick<Booking, "id" | "type" | "title" | "from_label" | "to_label" | "start_at" | "end_at" | "confirmation_no" | "status" | "city_id">;
export type TimelineDay = Pick<ItineraryDay, "id" | "date" | "city_id">;

export type BookingBadge = "confirmed" | "booked" | "pending";

export type TimelineEntry = {
  key: string;
  /** Booking type when there is a booking, else the stop's type. */
  type: string;
  time: string | null;
  title: string;
  done: boolean;
  badge: BookingBadge | null;
  isCheckout: boolean;
  isStay: boolean;
  stopId: string | null;
  bookingId: string | null;
};

type Part = "start" | "end";
export type BookingMatch = { booking: TimelineBooking; part: Part };

const STAY_TYPES = new Set(["hotel", "hostel", "apartment"]);
const TRANSPORT_TYPES = new Set(["flight", "train", "bus", "ferry", "car"]);

export const isStayBooking = (b: Pick<Booking, "type">) => STAY_TYPES.has(b.type);

/** A stop and a booking more than this far apart are different events. */
export const MATCH_WINDOW_MINUTES = 180;

/** Words that say what kind of thing it is, not which one. */
const GENERIC = new Set(
  "flight fly plane train rail bus ferry boat car drive rental transfer hotel hostel apartment airbnb stay check in out checkin checkout to from the at a an and of for airport station departure arrival depart arrive booking ticket room night overnight accommodation".split(" "),
);

const MODE_WORDS: Record<string, string> = {
  flight: "flight",
  fly: "flight",
  plane: "flight",
  train: "train",
  rail: "train",
  bus: "bus",
  ferry: "ferry",
  boat: "ferry",
  drive: "car",
  taxi: "local",
  metro: "local",
  subway: "local",
  uber: "local",
  walk: "local",
  shuttle: "local",
};

const words = (text: string | null | undefined) => normalizeName(text ?? "").split(" ").filter(Boolean);
const distinct = (text: string, without?: Set<string>) => new Set(words(text).filter((w) => !GENERIC.has(w) && !without?.has(w)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

export const bookingDate = (value: string | null) => value?.slice(0, 10) ?? null;
const bookingTime = (value: string | null) => (value && value.length >= 16 ? value.slice(11, 16) : null);
const stopTime = (value: string | null) => (value ? value.slice(0, 5) : null);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const gap = (a: string | null, b: string | null) => (a && b ? Math.abs(minutes(a) - minutes(b)) : null);

/** The transport mode a stop's title names, if any. */
export function modeInTitle(title: string): string | null {
  return words(title).map((w) => MODE_WORDS[w]).find(Boolean) ?? null;
}

const isCheckoutTitle = (title: string) => /check[\s-]?out/i.test(title);

export function stopClass(stop: Pick<TimelineStop, "title" | "type">): "transport" | "stay" | "activity" {
  if (stop.type === "stay" || /\b(hotel|hostel|check[\s-]?(in|out))\b/i.test(stop.title)) return "stay";
  const mode = modeInTitle(stop.title);
  if (stop.type === "transport" || mode === "flight" || mode === "train" || stop.title.includes("→")) return "transport";
  return "activity";
}

type Context = { cityId: string | null; cityName: (id: string | null) => string | null };

/** How well a stop and a booking fit (lower is better), or null when they are different events. */
function matchScore(stop: TimelineStop, b: TimelineBooking, part: Part, ctx: Context): number | null {
  const cls = stopClass(stop);
  const time = stopTime(stop.start_time);
  const other = bookingTime(part === "start" ? b.start_at : b.end_at);
  const apart = gap(time, other);
  const text = [b.title, b.from_label, b.to_label].filter(Boolean).join(" ");

  if (cls === "stay") {
    if (!isStayBooking(b) || (part === "end") !== isCheckoutTitle(stop.title)) return null;
    if (apart !== null && apart > MATCH_WINDOW_MINUTES) return null;
    const cities = new Set([...words(ctx.cityName(b.city_id)), ...words(ctx.cityName(ctx.cityId))]);
    const mine = distinct(stop.title, cities);
    const theirs = distinct(text, cities);
    if (mine.size && theirs.size && !shared(mine, theirs)) return null;
    // Another city's hotel, unless the stop names that city.
    if (part === "start" && ctx.cityId && b.city_id && ctx.cityId !== b.city_id && !shared(distinct(stop.title), new Set(words(ctx.cityName(b.city_id))))) return null;
    return apart ?? MATCH_WINDOW_MINUTES;
  }

  if (part === "end") return null;
  const mine = distinct(stop.title);
  const theirs = distinct(text);
  const common = shared(mine, theirs);

  if (cls === "transport") {
    if (!TRANSPORT_TYPES.has(b.type)) return null;
    const mode = modeInTitle(stop.title);
    if (mode && mode !== b.type) return null;
    if (apart !== null && apart > MATCH_WINDOW_MINUTES) return null;
    if (common) return common >= Math.min(2, mine.size, theirs.size) ? (apart ?? 90) : null;
    // No words in common (airport codes, flight numbers): only the same minute, or a bare "Flight", will do.
    if (apart === 0 && (mode === b.type || stop.title.includes("→"))) return 0;
    return !mine.size && mode === b.type ? (apart ?? 90) : null;
  }

  if (b.type !== "tour" && b.type !== "other") return null;
  if (apart !== null && apart > 60) return null;
  return common ? (apart ?? 60) : null;
}

/**
 * Which booking each stop describes. Each end of a booking goes to one stop at most, closest first.
 * Cancelled bookings match nothing.
 */
export function matchStopsToBookings(
  stops: TimelineStop[],
  bookings: TimelineBooking[],
  days: TimelineDay[],
  cityName: (id: string | null) => string | null = () => null,
): Map<string, BookingMatch> {
  const dayById = new Map(days.map((d) => [d.id, d]));
  const candidates: { stopId: string; booking: TimelineBooking; part: Part; score: number }[] = [];
  for (const stop of stops) {
    const day = dayById.get(stop.day_id);
    if (!day?.date) continue;
    for (const booking of bookings) {
      if (booking.status === "cancelled") continue;
      for (const part of ["start", "end"] as const) {
        if (bookingDate(part === "start" ? booking.start_at : booking.end_at) !== day.date) continue;
        const score = matchScore(stop, booking, part, { cityId: day.city_id, cityName });
        if (score !== null) candidates.push({ stopId: stop.id, booking, part, score });
      }
    }
  }
  const out = new Map<string, BookingMatch>();
  const taken = new Set<string>();
  // A stop already linked to a booking keeps it, whatever the words and times say.
  for (const stop of stops) {
    const day = dayById.get(stop.day_id);
    const booking = stop.booking_id ? bookings.find((b) => b.id === stop.booking_id && b.status !== "cancelled") : undefined;
    if (!booking || !day?.date) continue;
    const startsHere = bookingDate(booking.start_at) === day.date;
    const endsHere = isStayBooking(booking) && bookingDate(booking.end_at) === day.date;
    const part: Part = endsHere && (!startsHere || isCheckoutTitle(stop.title)) ? "end" : "start";
    if (!startsHere && !endsHere) continue;
    const slot = `${booking.id}:${part}`;
    if (taken.has(slot)) continue;
    out.set(stop.id, { booking, part });
    taken.add(slot);
  }
  for (const c of candidates.sort((a, b) => a.score - b.score)) {
    const slot = `${c.booking.id}:${c.part}`;
    if (out.has(c.stopId) || taken.has(slot)) continue;
    out.set(c.stopId, { booking: c.booking, part: c.part });
    taken.add(slot);
  }
  return out;
}

export function bookingBadge(b: Pick<Booking, "status" | "confirmation_no">): BookingBadge | null {
  if (b.status === "pending") return "pending";
  if (b.status === "cancelled") return null;
  return b.confirmation_no ? "confirmed" : "booked";
}

function bookingEntry(b: TimelineBooking, part: Part, stop: TimelineStop | null): TimelineEntry {
  const checkout = part === "end";
  return {
    key: `booking:${b.id}:${part}`,
    type: b.type,
    time: bookingTime(checkout ? b.end_at : b.start_at) ?? stopTime(stop?.start_time ?? null),
    title: checkout ? tr("bookings.checkOutNamed", { title: b.title }) : b.title,
    done: stop?.done ?? false,
    badge: bookingBadge(b),
    isCheckout: checkout,
    isStay: isStayBooking(b),
    stopId: stop?.id ?? null,
    bookingId: b.id,
  };
}

/** All-day items first, then by time. On a day you move, the new stay comes after the check-out. */
function order(entries: TimelineEntry[]) {
  const sorted = [...entries].sort((a, b) => (a.time === null ? (b.time === null ? 0 : -1) : b.time === null ? 1 : a.time.localeCompare(b.time)));
  const lastOut = sorted.findLastIndex((e) => e.isCheckout);
  if (lastOut < 0) return sorted;
  const early = sorted.slice(0, lastOut).filter((e) => e.isStay && !e.isCheckout);
  const rest = sorted.filter((e) => !early.includes(e));
  rest.splice(rest.indexOf(sorted[lastOut]!) + 1, 0, ...early);
  return rest;
}

/**
 * The timeline of one date. Pass every day row of that date (a travel day can have one per country),
 * all of their stops, and the bookings to consider.
 */
export function dayTimeline({ date, days, stops, bookings, cityName }: { date: string; days: TimelineDay[]; stops: TimelineStop[]; bookings: TimelineBooking[]; cityName?: (id: string | null) => string | null }): TimelineEntry[] {
  const ids = new Set(days.filter((d) => d.date === date).map((d) => d.id));
  const own = stops.filter((s) => ids.has(s.day_id)).sort((a, b) => a.order_index - b.order_index);
  const matches = matchStopsToBookings(own, bookings, days, cityName);
  const used = new Set([...matches.values()].map((m) => `${m.booking.id}:${m.part}`));

  const entries: TimelineEntry[] = own.map((s) => {
    const m = matches.get(s.id);
    if (m) return bookingEntry(m.booking, m.part, s);
    const stay = stopClass(s) === "stay";
    return { key: `stop:${s.id}`, type: s.type, time: stopTime(s.start_time), title: s.title, done: s.done, badge: null, isCheckout: stay && isCheckoutTitle(s.title), isStay: stay, stopId: s.id, bookingId: null };
  });

  for (const b of bookings) {
    if (b.status === "cancelled") continue;
    if (bookingDate(b.start_at) === date && !used.has(`${b.id}:start`)) entries.push(bookingEntry(b, "start", null));
    if (isStayBooking(b) && bookingDate(b.end_at) === date && bookingDate(b.start_at) !== date && !used.has(`${b.id}:end`)) entries.push(bookingEntry(b, "end", null));
  }
  return order(entries);
}
