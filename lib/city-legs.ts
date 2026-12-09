/**
 * The two legs of a city page: the way in and the way out. They come from the trip's legs (so what is
 * booked agrees with every other page) and are filled in from the structured "How do I get here" fields of
 * whoever owns the leg: the city, or its country stop for the first city of a country. Pure.
 */
import type { Stop } from "@/lib/route";
import type { TripLeg } from "@/lib/trip-legs";
import type { Booking } from "@/lib/types";

/** The leg columns of a city row or a country stop row. All optional: the columns come with 017 and 019. */
export type LegOwnerRow = {
  id: string;
  transport_mode?: string | null;
  transport_from?: string | null;
  transport_to?: string | null;
  transport_carrier?: string | null;
  transport_number?: string | null;
  transport_depart_date?: string | null;
  transport_depart_time?: string | null;
  transport_arrive_time?: string | null;
  transport_price?: number | null;
  transport_booked?: boolean | null;
  transport_booking_id?: string | null;
};

export type CityLeg = {
  direction: "arrival" | "departure";
  mode: string | null;
  from: string;
  to: string;
  date: string | null;
  time: string | null;
  arriveTime: string | null;
  carrier: string | null;
  number: string | null;
  price: number | null;
  booking: "booked" | "pending" | null;
  bookingId: string | null;
  /** The departure of the last city goes home. */
  toHome: boolean;
  /** Where the details of this leg are edited. */
  owner: { kind: "city" | "country"; id: string } | null;
  /** A new booking for this leg, ready for the booking dialog. */
  draft: Record<string, string | number>;
};

const BOOKABLE = ["flight", "train", "bus", "ferry", "car"];
const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const at = (date: string | null, time: string | null) => (date ? `${date}T${(time ?? "00:00").slice(0, 5)}` : "");

function build(
  direction: CityLeg["direction"],
  leg: TripLeg | undefined,
  owner: LegOwnerRow | null,
  ownerKind: "city" | "country" | null,
  ctx: { bookings: Booking[]; tripId: string; tripCountryId: string; cityId: string },
): CityLeg | null {
  if (!leg) return null;
  const linked = owner?.transport_booking_id ? ctx.bookings.find((b) => b.id === owner.transport_booking_id) : undefined;
  const mode = clean(owner?.transport_mode) ?? leg.mode;
  const from = clean(owner?.transport_from) ?? leg.from.name;
  const to = clean(owner?.transport_to) ?? leg.to.name;
  const date = clean(owner?.transport_depart_date) ?? (linked?.start_at?.slice(0, 10) ?? null) ?? leg.date;
  const time = clean(owner?.transport_depart_time) ?? (linked?.start_at && linked.start_at.length >= 16 ? linked.start_at.slice(11, 16) : null) ?? leg.time;
  const arriveTime = clean(owner?.transport_arrive_time) ?? (linked?.end_at && linked.end_at.length >= 16 ? linked.end_at.slice(11, 16) : null);
  const carrier = clean(owner?.transport_carrier);
  const number = clean(owner?.transport_number);
  const booking: CityLeg["booking"] = linked ? (linked.status === "booked" ? "booked" : linked.status === "pending" ? "pending" : null) : owner?.transport_booked ? "booked" : leg.booking;
  const code = [carrier, number].filter(Boolean).join(" ");
  return {
    direction,
    mode,
    from,
    to,
    date: date ?? leg.date,
    time,
    arriveTime,
    carrier,
    number,
    price: owner?.transport_price != null ? Number(owner.transport_price) : null,
    booking,
    bookingId: linked?.id ?? null,
    toHome: leg.to.home === true,
    owner: owner && ownerKind ? { kind: ownerKind, id: owner.id } : null,
    draft: {
      trip_id: ctx.tripId,
      trip_country_id: ctx.tripCountryId,
      city_id: ctx.cityId,
      type: mode && BOOKABLE.includes(mode) ? mode : "other",
      title: code ? `${code} · ${from} → ${to}` : `${from} → ${to}`,
      from_label: from,
      to_label: to,
      start_at: at(date ?? leg.date, time),
      end_at: arriveTime ? at(date ?? leg.date, arriveTime) : "",
    },
  };
}

/**
 * `stops` is the trip's route (buildStops), `legs` its legs (tripLegs), `owners` the city and country rows
 * that hold the structured fields. The arrival is the leg into this city; the departure is the leg into
 * the next stop, or the way home after the last one.
 */
export function cityLegs({
  cityId,
  tripId,
  tripCountryId,
  stops,
  legs,
  cities,
  countries,
  bookings,
}: {
  cityId: string;
  tripId: string;
  tripCountryId: string;
  stops: Stop[];
  legs: TripLeg[];
  cities: LegOwnerRow[];
  countries: LegOwnerRow[];
  bookings: Booking[];
}): { arrival: CityLeg | null; departure: CityLeg | null } {
  const key = `city:${cityId}`;
  const i = stops.findIndex((s) => s.key === key);
  const ctx = { bookings, tripId, tripCountryId, cityId };
  const ownerOf = (stop: Stop | undefined) => {
    if (!stop) return { row: null, kind: null } as const;
    const list = stop.transportOwner.kind === "city" ? cities : countries;
    return { row: list.find((r) => r.id === stop.transportOwner.id) ?? null, kind: stop.transportOwner.kind } as const;
  };
  const arrivalOwner = ownerOf(stops[i]);
  const next = i >= 0 ? stops[i + 1] : undefined;
  const departureOwner = ownerOf(next);
  return {
    arrival: build("arrival", legs.find((l) => l.to.key === key && !l.isReturn), arrivalOwner.row, arrivalOwner.kind, ctx),
    departure: build("departure", legs.find((l) => l.from.key === key), departureOwner.row, departureOwner.kind, ctx),
  };
}
