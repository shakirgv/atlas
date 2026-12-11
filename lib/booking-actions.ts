import { tr } from "@/lib/i18n";
/**
 * What a booking's actions and money chips need: the calendar file, directions, a duplicate for the way
 * back, the free-cancellation state and what is still to pay. Pure: server, browser and tests.
 */
import { buildCalendar, type IcsEvent } from "@/lib/ics";
import { bookingGroup, carrierTitle, extrasOf, isStay } from "@/lib/booking-model";
import { utcOf } from "@/lib/booking-time";
import type { Zones } from "@/lib/booking-place";
import type { Booking } from "@/lib/types";

const HOUR = 3_600_000;
const DAY = 86_400_000;

/** A calendar file with this booking alone, each time in its own end's zone. */
export function bookingIcs(b: Booking, zones: Zones, now = new Date()): string {
  const x = extrasOf(b);
  const route = b.from_label && b.to_label ? `${b.from_label} → ${b.to_label}` : null;
  const description = [b.confirmation_no ? tr("bookings.ics.reference", { code: b.confirmation_no }) : null, x.notes].filter(Boolean).join("\n") || null;
  const location = isStay(b.type) ? (b.to_label ?? b.from_label) : (b.from_label ?? b.to_label);
  const events: IcsEvent[] = [];
  const timed = (v: string | null) => Boolean(v && v.length >= 16);
  if (isStay(b.type)) {
    for (const [part, value, title] of [
      ["in", b.start_at, tr("bookings.checkInNamed", { title: b.title })],
      ["out", b.end_at, tr("bookings.checkOutNamed", { title: b.title })],
    ] as const) {
      if (!value) continue;
      if (!timed(value)) {
        const d = value.slice(0, 10);
        events.push({ uid: `booking-${b.id}-${part}`, title, location, description, allDay: true, start: d, end: nextDay(d) });
        continue;
      }
      const start = utcOf(value, zones.end)!;
      events.push({ uid: `booking-${b.id}-${part}`, title, location, description, allDay: false, start, end: new Date(start.getTime() + HOUR) });
    }
  } else {
    const value = b.start_at ?? b.end_at;
    if (value) {
      const title = route && !b.title.includes("→") ? `${b.title} (${route})` : b.title;
      if (!timed(value)) {
        const d = value.slice(0, 10);
        events.push({ uid: `booking-${b.id}`, title, location, description, allDay: true, start: d, end: nextDay(b.end_at?.slice(0, 10) ?? d) });
      } else {
        const start = utcOf(value, zones.start)!;
        const endAt = timed(b.end_at) ? utcOf(b.end_at, zones.end)! : null;
        events.push({ uid: `booking-${b.id}`, title, location, description, allDay: false, start, end: endAt && endAt > start ? endAt : new Date(start.getTime() + (bookingGroup(b.type) === "transport" ? 2 : 1) * HOUR) });
      }
    }
  }
  return buildCalendar(b.title, events, now);
}

const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/** A file name without characters a file system refuses. */
export const icsFileName = (title: string) => `${title.replace(/[^\p{L}\p{N} _.-]+/gu, "").trim().slice(0, 60) || "booking"}.ics`;

/** Google Maps directions to where the booking starts: the departure airport, the stay, the meeting point. */
export function directionsUrl(b: Booking): string | null {
  const x = extrasOf(b);
  const group = bookingGroup(b.type);
  const end = group === "stays" ? x.details.to : group === "tours" ? (x.details.from ?? x.details.to) : x.details.from;
  if (end?.lat != null && end?.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${end.lat},${end.lng}`;
  const text = group === "stays" ? (b.to_label ?? b.title) : group === "tours" ? (b.from_label ?? b.to_label) : end?.name ? end.name : b.from_label;
  if (!text) return null;
  const q = group === "transport" && end?.code ? `${end.code} airport` : text;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

/** The return journey: the same booking with the ends swapped, the dates and reference cleared. */
export function duplicateDraft(b: Booking): Partial<Booking> {
  const x = extrasOf(b);
  const swap = bookingGroup(b.type) === "transport";
  const details = swap ? { ...x.details, from: x.details.to ?? null, to: x.details.from ?? null, terminal_from: x.details.terminal_to ?? null, terminal_to: x.details.terminal_from ?? null, seat: null, number: null } : { ...x.details };
  return {
    ...b,
    id: "",
    title: swap ? carrierTitle({ carrier: x.details.carrier }) || b.title : b.title,
    from_label: swap ? b.to_label : b.from_label,
    to_label: swap ? b.from_label : b.to_label,
    start_tz: swap ? (b.end_tz ?? null) : (b.start_tz ?? null),
    end_tz: swap ? (b.start_tz ?? null) : (b.end_tz ?? null),
    start_at: null,
    end_at: null,
    free_cancel_until: null,
    payment_due: null,
    amount_paid: null,
    confirmation_no: swap ? null : b.confirmation_no,
    trip_country_id: swap ? null : b.trip_country_id,
    city_id: swap ? null : b.city_id,
    from_city: null,
    details,
  };
}

export type CancelState = { tone: "ok" | "soon" | "expired"; until: string; daysLeft: number } | null;

/** Free cancellation: fine, ending within 3 days (amber), or over (grey, non-refundable now). */
export function cancelState(b: Booking, zones: Zones, now = new Date()): CancelState {
  const until = extrasOf(b).freeCancelUntil;
  if (!until || b.status === "cancelled") return null;
  const zone = bookingGroup(b.type) === "stays" ? zones.end : zones.start;
  const at = utcOf(until, zone);
  if (!at) return null;
  const ms = at.getTime() - now.getTime();
  const daysLeft = Math.ceil(ms / DAY);
  return { tone: ms <= 0 ? "expired" : ms <= 3 * DAY ? "soon" : "ok", until, daysLeft };
}

export type PaymentDue = { amount: number | null; currency: string | null; due: string | null };

/** What is still to pay on a deposit or pay-at-property booking, and by when (check-in for pay at property). */
export function paymentDue(b: Booking): PaymentDue | null {
  const x = extrasOf(b);
  if (b.status === "cancelled" || (x.paymentStatus !== "deposit" && x.paymentStatus !== "pay_at_property")) return null;
  const cost = b.cost != null ? Number(b.cost) : null;
  const amount = cost != null ? Math.max(0, cost - (x.amountPaid ?? 0)) : null;
  const due = x.paymentDue ?? (x.paymentStatus === "pay_at_property" ? (b.start_at?.slice(0, 10) ?? null) : null);
  return { amount, currency: b.currency, due };
}
