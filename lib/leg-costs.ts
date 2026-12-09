/**
 * What the ways in and out of a country cost: the leg that enters it (from home or the previous
 * country) and, for the last country, the way home. A leg is priced by a planned "flights"
 * estimate titled with the leg ("Baku → Moscow"), else by its booking's cost. Pure.
 */
import type { TripLeg } from "@/lib/trip-legs";

export type LegCost = {
  key: string;
  label: string;
  mode: string | null;
  date: string | null;
  isReturn: boolean;
  fromHome: boolean;
  /** In the base currency; null = no estimate yet. */
  amount: number | null;
  source: "estimate" | "booking" | null;
  expenseId: string | null;
};

type ExpenseLike = { id: string; kind: string; title: string | null; amount_base: number | string; trip_country_id: string | null };
type BookingLike = { title: string; cost: number | null; currency: string | null };

export const legLabel = (l: Pick<TripLeg, "from" | "to">) => `${l.from.name} → ${l.to.name}`;

/** The legs that bring me into this country and, when it is the last one, back home. */
export function countryLegs(legs: TripLeg[], tripCountryId: string): TripLeg[] {
  return legs.filter((l) => l.tripCountryId === tripCountryId && (l.isReturn || l.from.home || l.from.tripCountryId !== tripCountryId));
}

export type MapLeg = { key: string; from: { name: string; lat: number; lng: number; home: boolean }; to: { name: string; lat: number; lng: number; home: boolean }; mode: string | null; isReturn: boolean };

/** The legs that can be drawn: both ends have coordinates. */
export function mapLegs(legs: TripLeg[]): MapLeg[] {
  return legs.flatMap((l) =>
    l.from.lat != null && l.from.lng != null && l.to.lat != null && l.to.lng != null
      ? [{ key: l.key, from: { name: l.from.name, lat: l.from.lat, lng: l.from.lng, home: Boolean(l.from.home) }, to: { name: l.to.name, lat: l.to.lat, lng: l.to.lng, home: Boolean(l.to.home) }, mode: l.mode, isReturn: l.isReturn }]
      : [],
  );
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function legCosts(legs: TripLeg[], expenses: ExpenseLike[], bookings: BookingLike[], baseCurrency: string): LegCost[] {
  return legs.map((l) => {
    const label = legLabel(l);
    const est = expenses.find((e) => e.kind === "planned" && e.title && norm(e.title) === norm(label));
    const booking = l.bookingTitle ? bookings.find((b) => b.title === l.bookingTitle && b.cost != null && (!b.currency || b.currency === baseCurrency)) : undefined;
    const amount = est ? Number(est.amount_base) : booking ? Number(booking.cost) : null;
    return {
      key: l.key,
      label,
      mode: l.mode,
      date: l.date,
      isReturn: l.isReturn,
      fromHome: Boolean(l.from.home),
      amount,
      source: est ? "estimate" : booking ? "booking" : null,
      expenseId: est?.id ?? null,
    };
  });
}

/** Booked costs that no estimate covers yet: they still belong in the estimated total. */
export function uncountedLegTotal(costs: LegCost[]) {
  return costs.filter((c) => c.source === "booking").reduce((s, c) => s + (c.amount ?? 0), 0);
}

export function unpricedLegs(costs: LegCost[]) {
  return costs.filter((c) => c.amount == null).length;
}

/** "2 legs have no cost. The total may be too low." */
export function unpricedWarning(n: number) {
  return n ? `${n === 1 ? "1 leg has" : `${n} legs have`} no cost. The total may be too low.` : null;
}

/** Every leg that crosses into a country or goes home: the ones whose cost a trip budget needs. */
export function crossingLegs(legs: TripLeg[]): TripLeg[] {
  return legs.filter((l) => l.isReturn || l.from.home || l.from.tripCountryId !== l.to.tripCountryId);
}

/** Leg costs for a whole trip: each leg is priced from the estimates of the country it is listed under. */
export function tripLegCosts(legs: TripLeg[], expenses: ExpenseLike[], bookings: BookingLike[], baseCurrency: string): LegCost[] {
  return legCosts(crossingLegs(legs), expenses, bookings, baseCurrency);
}
