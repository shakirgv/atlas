import { tr } from "@/lib/i18n";
import { fmtList } from "@/lib/format";
/**
 * Place status follows the itinerary. Pure rules, so they are tested:
 * a place on at least one day is Planned, a place on none is Want to go, and Visited is only ever set by the person.
 */
import type { PlaceStatus } from "@/lib/types";

/** The status a place should have, given the one it has and whether any itinerary day holds it. */
export function derivedStatus(current: string, scheduled: boolean): PlaceStatus {
  if (current === "visited") return "visited";
  return scheduled ? "planned" : "want";
}

/** What a person can pick by hand. Planned is never chosen: it follows the itinerary. */
export const PICKABLE_STATUSES = ["want", "visited"] as const satisfies readonly PlaceStatus[];

/** One day a place is on. */
export type PlaceDayRef = { itemId: string; dayId: string; tripCountryId: string; dayNumber: number; date: string | null; startTime: string | null };

/** "Day 2 · 10:00" — the first day the place is on. */
export function scheduleLabel(days: PlaceDayRef[]): string | null {
  const first = [...days].sort(byDay)[0];
  if (!first) return null;
  const time = first.startTime?.slice(0, 5);
  return time ? tr("places.scheduleLabelTime", { day: first.dayNumber, time }) : tr("itinerary.day.number", { number: first.dayNumber });
}

/** "Planned because it's on Day 2" (or "Days 2 and 5"). */
export function plannedBecause(days: PlaceDayRef[]): string {
  const nums = [...new Set(days.map((d) => d.dayNumber))].sort((a, b) => a - b);
  if (!nums.length) return tr("lib.placeStatus.plannedBecauseItsItinerary");
  if (nums.length === 1) return tr("lib.placeStatus.plannedBecauseItsDay", { nums: nums[0] });
  return tr("places.plannedBecauseDays", { days: fmtList(nums.map(String)) });
}

function byDay(a: PlaceDayRef, b: PlaceDayRef) {
  return a.dayNumber - b.dayNumber || (a.startTime ?? "").localeCompare(b.startTime ?? "");
}

/**
 * The planned day that has passed and still needs an answer: "Did you visit it?".
 * Only a Planned place qualifies, and only one whose latest dated day is before today.
 */
export function visitCheck(status: string, days: PlaceDayRef[], today: string): PlaceDayRef | null {
  if (status !== "planned") return null;
  const dated = days.filter((d) => d.date && d.date < today).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const upcoming = days.some((d) => !d.date || d.date >= today);
  // Another day still ahead means the place is not done with yet.
  return upcoming ? null : (dated[0] ?? null);
}

/** Ratings belong to a visit: stars show only once the place is Visited. */
export const canRate = (status: string) => status === "visited";
