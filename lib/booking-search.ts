/**
 * Finding bookings by what is typed: title, reference, places, carrier, notes, type or date.
 * Every word typed must appear somewhere, with or without accents.
 */
import { extrasOf } from "@/lib/booking-model";
import type { BookingView } from "@/lib/booking-view";
import { fmtDate } from "@/lib/dates";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { normalizeName } from "@/lib/normalize-name";
import type { BookingType } from "@/lib/types";

/** Everything a booking can be found by, folded into one searchable string. */
export function bookingSearchText(v: BookingView): string {
  const b = v.booking;
  const x = extrasOf(b);
  const d = x.details;
  const ends = [d.from, d.to].flatMap((e) => (e ? [e.code, e.name, e.city] : []));
  const dates = [b.start_at, b.end_at].flatMap((at) => (at && at.length >= 10 ? [at.slice(0, 10), fmtDate(at.slice(0, 10), "d MMM MMMM yyyy EEEE")] : []));
  const parts = [
    b.title,
    b.confirmation_no,
    b.from_label,
    b.to_label,
    v.fromCity,
    v.place.city,
    v.place.country,
    x.notes,
    d.carrier,
    d.number,
    d.provider,
    d.room_type,
    BOOKING_TYPE_META[b.type as BookingType]?.label ?? b.type,
    ...ends,
    ...dates,
  ];
  // The reference also without spaces or dashes, so "QX4 H8T" and "MET55821" still find it.
  const ref = (b.confirmation_no ?? "").replace(/[\s-]/g, "");
  return ` ${normalizeName(parts.filter(Boolean).join(" "))} ${ref.toLowerCase()} `;
}

/** True when every word of the query is found in the text (an empty query matches everything). */
export function matchesBookingQuery(text: string, query: string): boolean {
  const words = normalizeName(query).split(" ").filter(Boolean);
  return words.every((w) => text.includes(w));
}
