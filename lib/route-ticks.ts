/** Tick marks for the route timeline. How fine they are follows how many days are in view. Pure. */
import { formatDate } from "@/lib/format";
import { addDays, addMonths, addYears, differenceInCalendarDays, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import { toDate, weekStartsOn } from "@/lib/dates";

export type TickUnit = "day" | "week" | "month" | "year";

export const tickUnit = (days: number): TickUnit => (days <= 31 ? "day" : days <= 120 ? "week" : days <= 730 ? "month" : "year");

export type Tick = { day: number; label: string };

/**
 * Ticks from `start` over `total` days, drawn `width` pixels wide with `zoom` already applied to the
 * width. Labels that would sit closer than `gap` pixels are left blank, so they never overlap.
 */
export function timelineTicks({ start, total, width, zoom, gap = 44 }: { start: string; total: number; width: number; zoom: number; gap?: number }): Tick[] {
  const first = toDate(start);
  if (!first || total < 1) return [];
  const unit = tickUnit(Math.ceil(total / zoom));
  let date =
    unit === "day" ? first : unit === "week" ? startOfWeek(first, { weekStartsOn: weekStartsOn() }) : unit === "month" ? startOfMonth(first) : startOfYear(first);
  const step = (d: Date) => (unit === "day" ? addDays(d, 1) : unit === "week" ? addDays(d, 7) : unit === "month" ? addMonths(d, 1) : addYears(d, 1));
  if (date < first) date = step(date);
  const ticks: Tick[] = [];
  let lastLabel = -Infinity;
  let lastYear = first.getFullYear();
  for (; differenceInCalendarDays(date, first) < total; date = step(date)) {
    const day = differenceInCalendarDays(date, first);
    const x = (day / total) * width;
    let label = "";
    if (x - lastLabel >= gap) {
      const newYear = date.getFullYear() !== lastYear;
      label = unit === "year" ? formatDate(date, "yyyy") : unit === "month" ? formatDate(date, newYear || date.getMonth() === 0 ? "LLL yy" : "LLL") : formatDate(date, "d MMM");
      lastLabel = x;
      lastYear = date.getFullYear();
    }
    ticks.push({ day, label });
  }
  return ticks;
}
