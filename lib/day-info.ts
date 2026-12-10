/**
 * What a day header shows beside the stops: sunrise and sunset, the day's estimated cost and the walking.
 * Pure: server, browser and tests.
 */
import { daylight } from "@/lib/daylight";
import { costCurrency, toBase } from "@/lib/place-money";
import type { FxRates } from "@/lib/money";
import { fmtDistance } from "@/lib/format";

/** "HH:MM" in a time zone (the device's own when none is known). */
export function clockIn(d: Date, tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz || undefined }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  }
}

export type SunTimes = { sunrise: string; sunset: string } | { polar: "day" | "night" };

/** Local sunrise and sunset of a date at a city. Null without a date or coordinates. */
export function sunTimes(lat: number | null | undefined, lng: number | null | undefined, date: string | null | undefined, tz: string | null | undefined): SunTimes | null {
  if (lat == null || lng == null || !date) return null;
  const d = daylight(lat, lng, date.slice(0, 10));
  if (!d.sunrise || !d.sunset) return { polar: d.minutes > 0 ? "day" : "night" };
  return { sunrise: clockIn(d.sunrise, tz), sunset: clockIn(d.sunset, tz) };
}

type CostPlace = { cost_estimate: number | null; cost_currency: string | null; ticket_price?: number | null; country_code?: string | null };
type FoodExpense = { category: string; city_id: string | null; kind: string; amount_base: number };

/**
 * The food budget of a city for one day: its planned food spending over its nights. Null when nothing is
 * planned for food there.
 */
export function foodPerDay(expenses: FoodExpense[], cityId: string | null, nights: number): number | null {
  if (!cityId) return null;
  const total = expenses.filter((e) => e.category === "food" && e.kind === "planned" && e.city_id === cityId).reduce((s, e) => s + Number(e.amount_base || 0), 0);
  return total > 0 ? total / Math.max(1, nights) : null;
}

/** Nights between two dates, at least one. */
export function nightsBetween(arrive: string | null | undefined, depart: string | null | undefined): number {
  if (!arrive || !depart) return 1;
  return Math.max(1, Math.round((Date.parse(`${depart.slice(0, 10)}T00:00:00Z`) - Date.parse(`${arrive.slice(0, 10)}T00:00:00Z`)) / 86_400_000));
}

export type DayCost = { total: number; tickets: number; food: number | null; missing: number };

/**
 * The day's estimated cost in the base currency: each place's ticket (else its cost) plus the food budget.
 * `missing` counts places with a cost in a currency there is no rate for. Null when there is nothing to add up.
 */
export function dayCost(places: CostPlace[], food: number | null, baseCurrency: string, rates: FxRates | null): DayCost | null {
  let tickets = 0;
  let missing = 0;
  let any = false;
  for (const p of places) {
    const amount = p.ticket_price ?? p.cost_estimate;
    if (amount == null || !Number.isFinite(Number(amount)) || Number(amount) <= 0) continue;
    const v = toBase(Number(amount), costCurrency(p, baseCurrency), baseCurrency, rates);
    if (v === null) missing++;
    else {
      tickets += v;
      any = true;
    }
  }
  if (!any && food === null) return null;
  return { total: tickets + (food ?? 0), tickets, food, missing };
}

/** "3.2 km" or "850 m". */
export function walkLabel(meters: number): string {
  return fmtDistance(meters >= 1000 ? meters / 1000 : (Math.round(meters / 10) * 10) / 1000, { digits: 1 });
}
