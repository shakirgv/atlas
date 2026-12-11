import { tr } from "@/lib/i18n";
import type { BookingType } from "@/lib/types";

/** How a booking type lays out: the card it gets and what the form asks for. */
export type BookingLayout = "flight" | "journey" | "rental" | "stay" | "activity" | "generic";

type FieldCopy = { label: string; placeholder?: string };

export type BookingFields = {
  layout: BookingLayout;
  title: FieldCopy;
  /** Shown only when set. Stays keep their address in `to_label`; tours keep the meeting point in `from_label`. */
  from?: FieldCopy;
  to?: FieldCopy;
  start: FieldCopy;
  end: FieldCopy;
  confirmation: FieldCopy;
  /** Short codes (IATA) are shown in capitals. */
  codes?: boolean;
};

const stay = (type: "hotel" | "hostel" | "apartment", placeholder: string): BookingFields => ({
  layout: "stay",
  title: { get label() { return tr("bookings.fields.propertyName", { type: tr(`enums.bookingType.${type}`) }); }, placeholder },
  to: { get label() { return tr("bookings.fields.addressOrArea"); }, placeholder: "Tverskaya 3, Moscow" },
  start: { get label() { return tr("cities.stay.checkIn"); } },
  end: { get label() { return tr("cities.stay.checkOut"); } },
  confirmation: { get label() { return tr("bookings.fields.reservationNumber"); } },
});

export const BOOKING_FIELDS: Record<BookingType, BookingFields> = {
  flight: {
    layout: "flight",
    title: { get label() { return tr("bookings.fields.airlineFlight"); }, placeholder: "AZAL J2 8015" },
    from: { get label() { return tr("bookings.fields.fromAirport"); }, placeholder: "GYD" },
    to: { get label() { return tr("bookings.fields.toAirport"); }, placeholder: "VKO" },
    start: { get label() { return tr("bookings.fields.departs"); } },
    end: { get label() { return tr("bookings.fields.lands"); } },
    confirmation: { get label() { return tr("bookings.fields.pnr"); }, placeholder: "QX4H8T" },
    codes: true,
  },
  train: {
    layout: "journey",
    title: { get label() { return tr("enums.bookingType.train"); }, placeholder: "Sapsan 752A" },
    from: { get label() { return tr("bookings.fields.fromStation"); }, placeholder: "Moscow Leningradsky" },
    to: { get label() { return tr("bookings.fields.toStation"); }, placeholder: "St. Petersburg Moskovsky" },
    start: { get label() { return tr("bookings.fields.departs"); } },
    end: { get label() { return tr("bookings.fields.arrives"); } },
    confirmation: { get label() { return tr("bookings.fields.ticketNumber"); } },
  },
  bus: {
    layout: "journey",
    title: { get label() { return tr("enums.bookingType.bus"); }, placeholder: "FlixBus N712" },
    from: { get label() { return tr("bookings.fields.fromStop"); }, placeholder: "Munich ZOB" },
    to: { get label() { return tr("bookings.fields.toStop"); }, placeholder: "Prague Florenc" },
    start: { get label() { return tr("bookings.fields.departs"); } },
    end: { get label() { return tr("bookings.fields.arrives"); } },
    confirmation: { get label() { return tr("bookings.fields.ticketNumber"); } },
  },
  ferry: {
    layout: "journey",
    title: { get label() { return tr("enums.bookingType.ferry"); }, placeholder: "Tallink Silja Line" },
    from: { get label() { return tr("bookings.fields.fromPort"); }, placeholder: "Helsinki" },
    to: { get label() { return tr("bookings.fields.toPort"); }, placeholder: "Tallinn" },
    start: { get label() { return tr("bookings.fields.departs"); } },
    end: { get label() { return tr("bookings.fields.arrives"); } },
    confirmation: { get label() { return tr("bookings.fields.ticketNumber"); } },
  },
  car: {
    layout: "rental",
    title: { get label() { return tr("bookings.fields.rentalCar"); }, placeholder: "Sixt · VW Golf" },
    from: { get label() { return tr("bookings.fields.pickUpLocation"); }, placeholder: "Rome Fiumicino" },
    to: { get label() { return tr("bookings.fields.dropOffLocation"); }, placeholder: "Florence SMN" },
    start: { get label() { return tr("bookings.pickUp"); } },
    end: { get label() { return tr("bookings.dropOff"); } },
    confirmation: { get label() { return tr("bookings.fields.reservationNumber"); } },
  },
  hotel: stay("hotel", "Hotel Metropol"),
  hostel: stay("hostel", "Generator Hostel"),
  apartment: stay("apartment", "Airbnb near Nevsky Prospect"),
  tour: {
    layout: "activity",
    title: { get label() { return tr("bookings.fields.tour"); }, placeholder: "Kremlin guided tour" },
    from: { get label() { return tr("bookings.fields.meetingPoint"); }, placeholder: "Red Square, by the GUM entrance" },
    start: { get label() { return tr("bookings.fields.starts"); } },
    end: { get label() { return tr("bookings.fields.ends"); } },
    confirmation: { get label() { return tr("bookings.fields.voucherNumber"); } },
  },
  other: {
    layout: "generic",
    title: { get label() { return tr("common.title"); }, placeholder: "Bolshoi Theatre tickets" },
    from: { get label() { return tr("common.from"); } },
    to: { get label() { return tr("common.to"); } },
    start: { get label() { return tr("bookings.fields.starts"); } },
    end: { get label() { return tr("bookings.fields.ends"); } },
    confirmation: { get label() { return tr("bookings.fields.confirmationNumber"); } },
  },
};

export const bookingFields = (type: string | null | undefined): BookingFields =>
  BOOKING_FIELDS[(type ?? "other") as BookingType] ?? BOOKING_FIELDS.other;

/** Whole nights between two local timestamps (check-in → check-out), by calendar date. */
export function nightsBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) return null;
  const a = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10));
  const b = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10));
  const n = Math.round((b - a) / 86_400_000);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * "2h 25m" between two local timestamps, or null when it can't be told. Both are wall-clock times
 * without a zone, so this is only right when both ends are in the same place (a tour, not a flight).
 */
export function durationBetween(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start || !end || start.length < 16 || end.length < 16) return null;
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
  const mins = Math.round((ms(end) - ms(start)) / 60_000);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d) return `${d}d ${h}h`;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}
