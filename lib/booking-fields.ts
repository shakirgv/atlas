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

const stay = (name: string, placeholder: string): BookingFields => ({
  layout: "stay",
  title: { label: `${name} name`, placeholder },
  to: { label: "Address or area", placeholder: "Tverskaya 3, Moscow" },
  start: { label: "Check-in" },
  end: { label: "Check-out" },
  confirmation: { label: "Reservation number" },
});

export const BOOKING_FIELDS: Record<BookingType, BookingFields> = {
  flight: {
    layout: "flight",
    title: { label: "Airline and flight", placeholder: "AZAL J2 8015" },
    from: { label: "From airport", placeholder: "GYD" },
    to: { label: "To airport", placeholder: "VKO" },
    start: { label: "Departs" },
    end: { label: "Lands" },
    confirmation: { label: "Booking reference (PNR)", placeholder: "QX4H8T" },
    codes: true,
  },
  train: {
    layout: "journey",
    title: { label: "Train", placeholder: "Sapsan 752A" },
    from: { label: "From station", placeholder: "Moscow Leningradsky" },
    to: { label: "To station", placeholder: "St. Petersburg Moskovsky" },
    start: { label: "Departs" },
    end: { label: "Arrives" },
    confirmation: { label: "Ticket number" },
  },
  bus: {
    layout: "journey",
    title: { label: "Bus", placeholder: "FlixBus N712" },
    from: { label: "From stop", placeholder: "Munich ZOB" },
    to: { label: "To stop", placeholder: "Prague Florenc" },
    start: { label: "Departs" },
    end: { label: "Arrives" },
    confirmation: { label: "Ticket number" },
  },
  ferry: {
    layout: "journey",
    title: { label: "Ferry", placeholder: "Tallink Silja Line" },
    from: { label: "From port", placeholder: "Helsinki" },
    to: { label: "To port", placeholder: "Tallinn" },
    start: { label: "Departs" },
    end: { label: "Arrives" },
    confirmation: { label: "Ticket number" },
  },
  car: {
    layout: "rental",
    title: { label: "Rental company and car", placeholder: "Sixt · VW Golf" },
    from: { label: "Pick-up location", placeholder: "Rome Fiumicino" },
    to: { label: "Drop-off location", placeholder: "Florence SMN" },
    start: { label: "Pick-up" },
    end: { label: "Drop-off" },
    confirmation: { label: "Reservation number" },
  },
  hotel: stay("Hotel", "Hotel Metropol"),
  hostel: stay("Hostel", "Generator Hostel"),
  apartment: stay("Apartment", "Airbnb near Nevsky Prospect"),
  tour: {
    layout: "activity",
    title: { label: "Tour or activity", placeholder: "Kremlin guided tour" },
    from: { label: "Meeting point", placeholder: "Red Square, by the GUM entrance" },
    start: { label: "Starts" },
    end: { label: "Ends" },
    confirmation: { label: "Ticket or voucher number" },
  },
  other: {
    layout: "generic",
    title: { label: "Title", placeholder: "Bolshoi Theatre tickets" },
    from: { label: "From" },
    to: { label: "To" },
    start: { label: "Starts" },
    end: { label: "Ends" },
    confirmation: { label: "Confirmation number" },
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
