import { tr } from "@/lib/i18n";
import { differenceInCalendarDays } from "date-fns";

import type { Alert } from "@/lib/alerts";
import { fmtDate, toDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { bookingDate, isStayBooking, matchStopsToBookings, modeInTitle, stopClass, type TimelineDay, type TimelineStop } from "@/lib/timeline";
import { unpricedLegs, unpricedWarning, type LegCost } from "@/lib/leg-costs";
import { citiesWithoutStay } from "@/lib/city-page";
import { packingStats } from "@/lib/packing";
import { packingReminders } from "@/lib/packing-reminders";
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

type PackRow = Pick<PackingItem, "packed"> & { category?: string | null; to_buy?: boolean | null };

/** Share of the things to pack that are packed, 0 to 1 ("Before you go" tasks left out). An empty list counts as not started. */
export const packedShare = (items: PackRow[]) => packingStats(items).share;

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
  packing: PackRow[];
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
    out.push({ id: "passport-missing", level: "warning", kind: "passport", title: tr("trips.checks.noPassportTitle"), detail: tr("trips.checks.noPassportBody"), href: "/documents", action: tr("trips.checks.addPassport") });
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
      action: tr("common.bookings"),
    });
  }

  const noStay = citiesWithoutStay(cities, bookings, today);
  if (noStay.length) {
    out.push({
      id: "no-stay",
      level: "warning",
      kind: "booking",
      title: noStay.length === 1 ? tr("trips.checks.noStayOne", { city: noStay[0]!.name }) : tr("trips.checks.noStayMany", { count: noStay.length }),
      detail: noStay.slice(0, 3).map((c) => c.name).join(", ") + (noStay.length > 3 ? "…" : ""),
      href: noStay.length === 1 ? `/cities/${noStay[0]!.id}` : "/bookings",
      action: noStay.length === 1 ? tr("trips.checks.addStay") : tr("common.bookings"),
    });
  }

  const left = departure ? differenceInCalendarDays(toDate(departure)!, toDate(today)!) : null;
  // In the last days: "Start packing: X items left", "X items not packed", "N things to buy".
  const reminders = packingReminders({ tripId: trip.id, left, items: packing });
  for (const r of reminders) out.push({ id: `packing-${r.kind}`, level: r.level, kind: "packing", title: r.title, detail: r.detail, href: r.href, action: r.kind === "buy" ? tr("packing.views.shopping") : tr("common.packing") });
  if (left !== null && left >= 0 && !reminders.some((r) => r.kind !== "buy")) {
    const share = packedShare(packing);
    const soon = left <= 7;
    if (packing.length === 0 || (share === 0 && left > 3) || (soon && share < 0.5 && left > 3)) {
      out.push({
        id: "packing",
        level: soon ? "warning" : "info",
        kind: "packing",
        title: share === 0 ? tr("trips.checks.packingNotStarted") : tr("trips.checks.packingProgress", { percent: Math.round(share * 100) }),
        detail: left === 0 ? tr("trips.checks.leaveToday") : tr("lib.tripChecks.leave", { days: tr("units.days", { count: left }), date: fmtDate(departure) }),
        href: `/packing?trip=${trip.id}`,
        action: tr("common.packing"),
      });
    }
  }

  if (budget.total > 0 && budget.planned >= budget.total * 0.95) {
    const buffer = budget.total - budget.planned;
    out.push({
      id: "buffer",
      level: buffer < 0 ? "danger" : "warning",
      kind: "budget",
      title: buffer < 0 ? tr("trips.checks.overBudget") : tr("trips.checks.noBuffer"),
      detail: tr("trips.checks.bufferBody", { percent: Math.round((budget.planned / budget.total) * 100), amount: formatMoney(buffer, currency) }),
      href: "/budget",
      action: tr("common.budget"),
    });
  }

  const unpriced = unpricedLegs(legCosts);
  if (unpriced) {
    out.push({ id: "leg-costs", level: "warning", kind: "budget", title: unpricedWarning(unpriced)!, detail: legCosts.filter((l) => l.amount == null).slice(0, 3).map((l) => l.label).join(", "), href: "/budget", action: tr("common.budget") });
  }

  const insured = documents.some((d) => d.type === "insurance" && (!d.trip_id || d.trip_id === trip.id) && (!d.expiry_date || d.expiry_date >= (departure ?? today)));
  if (!insured) {
    out.push({ id: "insurance", level: "warning", kind: "insurance", title: tr("trips.checks.noInsuranceTitle"), detail: tr("trips.checks.noInsuranceBody"), href: "/documents", action: tr("trips.checks.addInsurance") });
  }
  return out;
}

const RANK = { danger: 0, warning: 1, info: 2 };
export const bySeverity = (alerts: Alert[]) => [...alerts].sort((a, b) => RANK[a.level] - RANK[b.level]);
