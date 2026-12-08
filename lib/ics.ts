/**
 * A trip as an iCalendar file (RFC 5545): one all-day event per stop, and timed events for bookings and
 * for flights that only exist in the itinerary. Times are stored as local wall time, so each is turned
 * into UTC with the zone of the place it happens in; calendars then show it correctly anywhere.
 */
import { TZDate } from "@date-fns/tz";
import { shiftIso } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize-name";
import type { Stop } from "@/lib/route";
import { bookingDate, isStayBooking, matchStopsToBookings, modeInTitle, stopClass, type TimelineBooking, type TimelineDay, type TimelineStop } from "@/lib/timeline";
import { isValidTimeZone } from "@/lib/timezones";

export type IcsStop = Pick<Stop, "key" | "name" | "tz" | "arrive" | "depart"> & { country: string; cityId: string | null };
export type IcsHome = { name: string; tz: string | null };

export type IcsEvent = {
  uid: string;
  title: string;
  location?: string | null;
  description?: string | null;
} & ({ allDay: true; start: string; end: string } | { allDay: false; start: Date; end: Date });

const TRANSPORT = new Set(["flight", "train", "bus", "ferry", "car"]);
const HOUR = 3_600_000;

/** "2027-02-03T14:30" in a zone → the moment it happens. Without a usable zone it is read as UTC. */
export function wallTimeToUtc(value: string, tz: string | null | undefined): Date {
  const [y = 1970, m = 1, d = 1, h = 0, min = 0] = value.split(/\D+/).slice(0, 5).map(Number);
  if (!isValidTimeZone(tz)) return new Date(Date.UTC(y, m - 1, d, h, min));
  return new Date(new TZDate(y, m - 1, d, h, min, tz).getTime());
}

const dated = (stops: IcsStop[]) => stops.filter((s) => s.arrive || s.depart);

/** The zone you're in on a date. On a travel day, `side` picks the place you leave or the place you reach. */
function zoneOnDate(date: string, side: "from" | "to", stops: IcsStop[], home: IcsHome): string | null {
  const list = dated(stops);
  const first = list[0];
  const last = list.at(-1);
  if (!first || !last) return home.tz;
  const firstDay = first.arrive ?? first.depart!;
  const lastDay = last.depart ?? last.arrive!;
  if (date < firstDay || (side === "from" && date === firstDay)) return home.tz;
  if (date > lastDay || (side === "to" && date === lastDay)) return home.tz;
  const covers = list.filter((s) => (s.arrive ?? s.depart!) <= date && date <= (s.depart ?? s.arrive!));
  const pick = side === "from" ? (covers.find((s) => s.depart === date) ?? covers[0]) : (covers.findLast((s) => s.arrive === date) ?? covers.at(-1));
  // A gap between stops: the last place reached.
  return (pick ?? list.findLast((s) => (s.arrive ?? s.depart!) <= date))?.tz ?? home.tz;
}

/** The stop or home a typed "from"/"to" names. */
function zoneNamed(label: string | null, stops: IcsStop[], home: IcsHome): string | null {
  const text = ` ${normalizeName(label ?? "")} `;
  if (!text.trim()) return null;
  const named = (name: string) => normalizeName(name) && text.includes(` ${normalizeName(name)} `);
  if (named(home.name)) return home.tz;
  return stops.find((s) => named(s.name))?.tz ?? null;
}

export function tripEvents({
  tripTitle,
  stops,
  bookings,
  days,
  items,
  home,
}: {
  tripTitle: string;
  stops: IcsStop[];
  bookings: TimelineBooking[];
  days: TimelineDay[];
  items: TimelineStop[];
  home: IcsHome;
}): IcsEvent[] {
  const events: IcsEvent[] = [];
  const cityStop = new Map(stops.filter((s) => s.cityId).map((s) => [s.cityId!, s]));
  const zoneOf = (cityId: string | null, date: string, side: "from" | "to") => (cityId && cityStop.get(cityId)?.tz) || zoneOnDate(date, side, stops, home);

  for (const s of stops) {
    const from = s.arrive ?? s.depart;
    if (!from) continue;
    const to = s.depart && s.depart >= from ? s.depart : from;
    const place = s.name === s.country ? s.country : `${s.name}, ${s.country}`;
    // The end of an all-day event is the day after its last day.
    events.push({ uid: `stop-${s.key}`, title: place, location: place, description: tripTitle, allDay: true, start: from, end: shiftIso(to, 1) });
  }

  const live = bookings.filter((b) => b.status !== "cancelled" && (b.start_at || b.end_at));
  for (const b of live) {
    const description = [b.confirmation_no ? `Confirmation: ${b.confirmation_no}` : null, b.status === "pending" ? "Not confirmed yet" : null, tripTitle].filter(Boolean).join("\n");
    const add = (uid: string, title: string, location: string | null, start: Date, end: Date) =>
      events.push({ uid, title, location, description, allDay: false, start, end: end > start ? end : new Date(start.getTime() + HOUR) });
    const timed = (v: string | null): v is string => Boolean(v && v.length >= 16);
    // A booking with a date but no time stays an all-day entry rather than an invented midnight.
    const allDay = (uid: string, title: string, date: string, last = date) => events.push({ uid, title, description, allDay: true, start: date, end: shiftIso(last, 1) });

    if (isStayBooking(b)) {
      for (const [part, value, title] of [
        ["in", b.start_at, `Check-in · ${b.title}`],
        ["out", b.end_at, `Check-out · ${b.title}`],
      ] as const) {
        const date = bookingDate(value);
        if (!date) continue;
        if (!timed(value)) {
          allDay(`booking-${b.id}-${part}`, title, date);
          continue;
        }
        const start = wallTimeToUtc(value, zoneOf(b.city_id, date, part === "in" ? "to" : "from"));
        add(`booking-${b.id}-${part}`, title, b.to_label ?? b.from_label, start, new Date(start.getTime() + HOUR));
      }
      continue;
    }

    const startValue = (b.start_at ?? b.end_at)!;
    const date = bookingDate(startValue)!;
    const moving = TRANSPORT.has(b.type);
    const route = b.from_label && b.to_label ? `${b.from_label} → ${b.to_label}` : null;
    const title = route && !b.title.includes("→") ? `${b.title} (${route})` : b.title;
    if (!timed(startValue)) {
      allDay(`booking-${b.id}`, title, date, bookingDate(b.end_at) ?? date);
      continue;
    }
    const fromTz = moving ? (zoneNamed(b.from_label, stops, home) ?? zoneOnDate(date, "from", stops, home)) : zoneOf(b.city_id, date, "to");
    const start = wallTimeToUtc(startValue, fromTz);
    let end = new Date(start.getTime() + (moving ? 2 : 1) * HOUR);
    if (timed(b.end_at)) {
      const endDate = bookingDate(b.end_at)!;
      const toTz = moving ? (zoneNamed(b.to_label, stops, home) ?? zoneOnDate(endDate, "to", stops, home)) : fromTz;
      end = wallTimeToUtc(b.end_at, toTz);
    }
    add(`booking-${b.id}`, title, b.from_label ?? b.to_label, start, end);
  }

  // Flights written into the itinerary that no booking already covers.
  const matched = matchStopsToBookings(items, live, days);
  const dayById = new Map(days.map((d) => [d.id, d]));
  for (const item of items) {
    const date = dayById.get(item.day_id)?.date;
    if (!date || !item.start_time || matched.has(item.id) || stopClass(item) !== "transport" || modeInTitle(item.title) !== "flight") continue;
    const origin = item.title.includes("→") ? item.title.split("→")[0]! : null;
    const start = wallTimeToUtc(`${date}T${item.start_time.slice(0, 5)}`, zoneNamed(origin, stops, home) ?? zoneOnDate(date, "from", stops, home));
    events.push({ uid: `flight-${item.id}`, title: item.title, description: tripTitle, allDay: false, start, end: new Date(start.getTime() + 2 * HOUR) });
  }
  return events;
}

const escapeText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Lines longer than 75 bytes continue on the next line after a space, never splitting a character. */
export function foldLine(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      parts.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n");
}

export function buildCalendar(name: string, events: IcsEvent[], now = new Date()) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Atlas//Trips//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escapeText(name)}`];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid.replace(/:/g, "-")}@atlas`, `DTSTAMP:${stamp(now)}`);
    if (e.allDay) lines.push(`DTSTART;VALUE=DATE:${e.start.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${e.end.replace(/-/g, "")}`, "TRANSP:TRANSPARENT");
    else lines.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`);
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
