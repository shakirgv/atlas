import { tr } from "@/lib/i18n";
/** The structured "How do I get here" leg of a country stop. Pure: server, browser and tests. */
import { shiftIso } from "@/lib/dates";
import type { TripCountryOutput } from "@/lib/validation";

/** The leg fields a country stop and a city share. */
export type LegFields = Pick<
  TripCountryOutput,
  "transport_mode" | "transport_from" | "transport_to" | "transport_carrier" | "transport_number" | "transport_depart_date" | "transport_depart_time" | "transport_arrive_time" | "transport_price" | "transport_booked"
>;

const BOOKABLE = ["flight", "train", "bus", "ferry", "car"] as const;

/** The booking a leg becomes: type from the mode, times from the departure date and clock times. */
export function legBooking(leg: LegFields, ctx: { tripId: string; tripCountryId: string; countryName: string; currency: string; cityId?: string }) {
  const at = (time: string | null, date: string | null) => (date ? `${date}T${(time ?? "00:00").slice(0, 5)}` : null);
  const date = leg.transport_depart_date;
  // An arrival clock time earlier than the departure is the next day.
  const arriveDate = date && leg.transport_arrive_time && leg.transport_depart_time && leg.transport_arrive_time < leg.transport_depart_time ? shiftIso(date, 1) : date;
  const route = [leg.transport_from, leg.transport_to ?? ctx.countryName].filter(Boolean).join(" → ");
  const code = [leg.transport_carrier, leg.transport_number].filter(Boolean).join(" ");
  return {
    trip_id: ctx.tripId,
    trip_country_id: ctx.tripCountryId,
    ...(ctx.cityId ? { city_id: ctx.cityId } : {}),
    type: (BOOKABLE as readonly string[]).includes(leg.transport_mode ?? "") ? (leg.transport_mode as (typeof BOOKABLE)[number]) : ("other" as const),
    title: (code ? `${code} · ${route}` : route) || tr("cash.history.to", { wallet: ctx.countryName }),
    from_label: leg.transport_from,
    to_label: leg.transport_to ?? ctx.countryName,
    start_at: at(leg.transport_depart_time, date),
    end_at: leg.transport_arrive_time ? at(leg.transport_arrive_time, arriveDate) : null,
    cost: leg.transport_price,
    currency: leg.transport_price != null ? ctx.currency : null,
    status: leg.transport_booked ? ("booked" as const) : ("pending" as const),
  };
}


type Stop = { id: string; name: string; arrive_date: string | null; depart_date: string | null };

/**
 * What is wrong with a stop's new dates: outside the trip, or overlapping another stop. Leaving one
 * country and arriving in the next on the same day is a travel day, not an overlap.
 */
export function stayWarnings(range: { start: string; end: string }, ctx: { tripStart: string | null; tripEnd: string | null; others: Stop[] }) {
  const out: { kind: "outside" | "overlap"; name?: string; start?: string; end?: string }[] = [];
  if (!range.start || !range.end) return out;
  if ((ctx.tripStart && range.start < ctx.tripStart) || (ctx.tripEnd && range.end > ctx.tripEnd)) out.push({ kind: "outside" });
  for (const o of ctx.others) {
    if (!o.arrive_date || !o.depart_date) continue;
    const start = range.start > o.arrive_date ? range.start : o.arrive_date;
    const end = range.end < o.depart_date ? range.end : o.depart_date;
    if (start < end) out.push({ kind: "overlap", name: o.name, start, end });
  }
  return out;
}
