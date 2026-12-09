import { differenceInCalendarDays } from "date-fns";
import { pluralize } from "@/lib/plural";
import type { Alert } from "@/lib/alerts";
import { fmtDate, toDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { bookingDate, isStayBooking, matchStopsToBookings, modeInTitle, stopClass, type TimelineDay, type TimelineStop } from "@/lib/timeline";
import { unpricedLegs, unpricedWarning, type LegCost } from "@/lib/leg-costs";
import { citiesWithoutStay } from "@/lib/city-page";
import type { Booking, DocumentRow, PackingItem, Trip, TripCountry } from "@/lib/types";

type Dated = Pick<TripCountry, "trip_id" | "arrive_date" | "depart_date">;

/** A trip's first and last day: its own dates, else what its countries span. */
export function tripDates(trip: Pick<Trip, "id" | "start_date" | "end_date">, countries: Dated[]) {
  const own = countries.filter((c) => c.trip_id === trip.id);
  const arrivals = own.flatMap((c) => (c.arrive_date ? [c.arrive_date] : [])).sort();
  const departures = own.flatMap((c) => (c.depart_date ? [c.depart_date] : [])).sort();
  const departure = trip.start_date ?? arrivals[0] ?? null;
  return { departure, end: trip.end_date ?? departures.at(-1) ?? null };
}

/** Share of the packing list ticked off, 0 to 1. An empty list counts as not started. */
export const packedShare = (items: Pick<PackingItem, "packed">[]) => (items.length ? items.filter((i) => i.packed).length / items.length : 0);

/** Flights and hotels written into the itinerary, or waiting as pending bookings, that nothing confirms. */
export function unbooked(stops: TimelineStop[], bookings: Booking[], days: TimelineDay[], today: string, cityName?: (id: string | null) => string | null): string[] {
  const dayById = new Map(days.map((d) => [d.id, d]));
  const matches = matchStopsToBookings(stops, bookings, days, cityName);
  const confirmedStays = bookings.filter((b) => b.status === "booked" && isStayBooking(b));
  const titles: string[] = [];
  for (const s of stops) {
    const date = dayById.get(s.day_id)?.date;
    if (!date || date < today) continue;
    const cls = stopClass(s);
    const mode = modeInTitle(s.title);
    const flight = cls === "transport" && (mode === "flight" || (!mode && s.title.includes("→")));
    if (!flight && cls !== "stay") continue;
    if (matches.get(s.id)?.booking.status === "booked") continue;
    // A night inside a booked stay is covered, whatever the stop is called.
    if (cls === "stay" && confirmedStays.some((b) => (bookingDate(b.start_at) ?? "9999") <= date && date <= (bookingDate(b.end_at) ?? bookingDate(b.start_at) ?? ""))) continue;
    if (!matches.has(s.id)) titles.push(s.title);
  }
  for (const b of bookings) {
    if (b.status === "pending" && (b.type === "flight" || isStayBooking(b)) && (bookingDate(b.start_at) ?? today) >= today) titles.push(b.title);
  }
  return [...new Set(titles)];
}

export type TripCheckInput = {
  today: string;
  trip: Trip;
  departure: string | null;
  end: string | null;
  documents: DocumentRow[];
  bookings: Booking[];
  days: TimelineDay[];
  stops: TimelineStop[];
  packing: Pick<PackingItem, "packed">[];
  budget: { total: number; planned: number };
  currency: string;
  cityName?: (id: string | null) => string | null;
  /** The trip's cities, for the ones with no stay booked. */
  cities?: { id: string; name: string; trip_country_id: string; arrive_date: string | null; depart_date: string | null }[];
  /** Legs into each country and home; an unpriced one makes the estimates look lower than they are. */
  legCosts?: LegCost[];
};

/** Readiness checks for one trip that hasn't ended yet. Weather is checked in the browser, where it loads. */
export function tripChecks({ today, trip, departure, end, documents, bookings, days, stops, packing, budget, currency, cityName, cities = [], legCosts = [] }: TripCheckInput): Alert[] {
  if (trip.status === "completed" || (end && end < today)) return [];
  const out: Alert[] = [];

  if (!documents.some((d) => d.type === "passport" && d.expiry_date)) {
    out.push({ id: "passport-missing", level: "warning", kind: "passport", title: "No passport expiry saved", detail: "Add your passport so Atlas can check it covers the trip.", href: "/documents", action: "Add passport" });
  }

  const open = unbooked(stops, bookings, days, today, cityName);
  if (open.length) {
    out.push({
      id: "unbooked",
      level: "warning",
      kind: "booking",
      title: open.length === 1 ? "1 flight or hotel isn't confirmed" : `${open.length} flights or hotels aren't confirmed`,
      detail: open.slice(0, 3).join(", ") + (open.length > 3 ? "…" : ""),
      href: "/bookings",
      action: "Bookings",
    });
  }

  const noStay = citiesWithoutStay(cities, bookings, today);
  if (noStay.length) {
    out.push({
      id: "no-stay",
      level: "warning",
      kind: "booking",
      title: noStay.length === 1 ? `No stay booked in ${noStay[0]!.name}` : `${noStay.length} cities have no stay booked`,
      detail: noStay.slice(0, 3).map((c) => c.name).join(", ") + (noStay.length > 3 ? "…" : ""),
      href: noStay.length === 1 ? `/cities/${noStay[0]!.id}` : "/bookings",
      action: noStay.length === 1 ? "Add stay" : "Bookings",
    });
  }

  const left = departure ? differenceInCalendarDays(toDate(departure)!, toDate(today)!) : null;
  if (left !== null && left >= 0) {
    const share = packedShare(packing);
    const soon = left <= 7;
    if (share === 0 || (soon && share < 0.5)) {
      out.push({
        id: "packing",
        level: soon ? "warning" : "info",
        kind: "packing",
        title: share === 0 ? "Packing not started" : `Packing is ${Math.round(share * 100)}% done`,
        detail: left === 0 ? "You leave today." : `You leave in ${pluralize(left, "day")}, on ${fmtDate(departure)}.`,
        href: "/packing",
        action: "Packing",
      });
    }
  }

  if (budget.total > 0 && budget.planned >= budget.total * 0.95) {
    const buffer = budget.total - budget.planned;
    out.push({
      id: "buffer",
      level: buffer < 0 ? "danger" : "warning",
      kind: "budget",
      title: buffer < 0 ? "Estimates are over budget" : "Almost no budget buffer",
      detail: `Estimates are ${Math.round((budget.planned / budget.total) * 100)}% of the budget. Buffer: ${formatMoney(buffer, currency)}.`,
      href: "/budget",
      action: "Budget",
    });
  }

  const unpriced = unpricedLegs(legCosts);
  if (unpriced) {
    out.push({ id: "leg-costs", level: "warning", kind: "budget", title: unpricedWarning(unpriced)!, detail: legCosts.filter((l) => l.amount == null).slice(0, 3).map((l) => l.label).join(", "), href: "/budget", action: "Budget" });
  }

  const insured = documents.some((d) => d.type === "insurance" && (!d.trip_id || d.trip_id === trip.id) && (!d.expiry_date || d.expiry_date >= (departure ?? today)));
  if (!insured) {
    out.push({ id: "insurance", level: "warning", kind: "insurance", title: "No travel insurance saved", detail: "Save the policy so it's at hand on the road.", href: "/documents", action: "Add insurance" });
  }
  return out;
}

const RANK = { danger: 0, warning: 1, info: 2 };
export const bySeverity = (alerts: Alert[]) => [...alerts].sort((a, b) => RANK[a.level] - RANK[b.level]);
