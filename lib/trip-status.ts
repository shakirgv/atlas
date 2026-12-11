import { tr } from "@/lib/i18n";
/**
 * The one rule for a trip's status, length and countdown. The user only chooses between Planning and
 * Dreaming; Ongoing and Completed follow from the dates. Pure: server, browser and tests.
 */
import { differenceInCalendarDays, differenceInCalendarMonths, differenceInCalendarYears } from "date-fns";
import { daysBetween, toDate } from "@/lib/dates";
import { daysNightsText } from "@/lib/stay";
import { DREAM_TRIP_STATUS } from "@/lib/map-status";
import type { TripStatus } from "@/lib/types";

type Dated = { status: string; start_date: string | null; end_date: string | null };

export function effectiveTripStatus(trip: Dated, today: string): TripStatus {
  if (trip.status === DREAM_TRIP_STATUS) return "dreaming";
  const start = trip.start_date;
  const end = trip.end_date;
  if (end && end < today) return "completed";
  if (start && start <= today) return "ongoing";
  if (start || end) return "planning";
  // Without any date there is nothing to work out, so a status saved before stays.
  return trip.status === "completed" || trip.status === "ongoing" ? trip.status : "planning";
}

export const withEffectiveStatus = <T extends Dated>(trips: T[], today: string): T[] => trips.map((t) => ({ ...t, status: effectiveTripStatus(t, today) }));

/** "14 days · 13 nights". Empty without both dates. */
export function lengthText(start: string | null | undefined, end: string | null | undefined) {
  return daysNightsText(start, end);
}

/** A trip's length in the largest unit that reads well: "14 days", "5 months", "6 years". */
export function spanText(days: number) {
  if (days <= 0) return "";
  if (days >= 548) return tr("units.years", { count: Math.round(days / 365.25) });
  if (days >= 90) return tr("units.months", { count: Math.round(days / 30.44) });
  return tr("units.days", { count: days });
}

function ago(end: string, today: string) {
  const a = toDate(today)!;
  const b = toDate(end)!;
  const days = differenceInCalendarDays(a, b);
  if (days === 1) return "yesterday";
  if (days < 45) return `${tr("units.days", { count: days })} ago`;
  const months = Math.max(2, differenceInCalendarMonths(a, b));
  if (months < 12) return `${tr("units.months", { count: months })} ago`;
  const years = Math.max(1, differenceInCalendarYears(a, b));
  return `${tr("units.years", { count: years })} ago`;
}

/** "64 days to go", "Day 3 of 14" or "Ended 2 months ago". Null without the dates to say it. */
export function tripCountdown(trip: Pick<Dated, "start_date" | "end_date">, today: string): string | null {
  const { start_date: start, end_date: end } = trip;
  if (end && end < today) return tr("lib.tripStatus.ended", { ago: ago(end, today) });
  if (!start) return null;
  if (start > today) {
    const left = differenceInCalendarDays(toDate(start)!, toDate(today)!);
    return left === 1 ? tr("trips.countdown.startsTomorrow") : `${tr("units.days", { count: left })} to go`;
  }
  const day = daysBetween(start, today);
  const total = daysBetween(start, end);
  return total ? tr("trips.countdown.dayOfTotal", { day, total }) : tr("trips.countdown.day", { day });
}
