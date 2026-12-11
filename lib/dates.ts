import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  isValid,
  parseISO,
} from "date-fns";
import { daysNightsText } from "@/lib/stay";
import { datePattern, fmtClock, fmtRelativeDays, fmtRelativeTime, formatDate, monthNames, shortDatePattern, textualDates, unitPrefs } from "@/lib/format";
import { tr } from "@/lib/i18n";

/** Monday or Sunday, from Settings → Units & formats. */
export const weekStartsOn = () => unitPrefs().weekStart;
/** The full date pattern from Settings → Units & formats ("8 Dec 2026" by default). */
export const dateFormat = () => datePattern();

/** Parse a `yyyy-MM-dd` (or ISO) string as a local date. */
export function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  const d = parseISO(value);
  return isValid(d) ? d : null;
}

export function fmtDate(value: string | Date | null | undefined, pattern?: string) {
  const d = toDate(value);
  return d ? formatDate(d, pattern ?? datePattern()) : "—";
}

export function fmtShort(value: string | Date | null | undefined) {
  return fmtDate(value, shortDatePattern());
}

export function fmtRange(start: string | null | undefined, end: string | null | undefined) {
  const s = toDate(start);
  const e = toDate(end);
  const full = datePattern();
  const f = (d: Date, p: string) => formatDate(d, p);
  if (!s && !e) return tr("common.noDatesYet");
  if (s && !e) return tr("common.fromDate", { date: f(s, full) });
  if (!s && e) return tr("common.untilDate", { date: f(e, full) });
  if (f(s!, full) === f(e!, full)) return f(s!, full);
  const range = (a: string, b: string) => tr("units.dateRange", { start: a, end: b });
  // Numeric formats repeat the whole date: "08/12/2026 – 14/12/2026" reads better than a cut-down start.
  if (!textualDates()) return range(f(s!, full), f(e!, full));
  if (s!.getFullYear() === e!.getFullYear()) {
    if (s!.getMonth() === e!.getMonth()) return range(f(s!, "dd"), f(e!, full));
    return range(f(s!, "dd MMM"), f(e!, full));
  }
  return range(f(s!, full), f(e!, full));
}

/** Compact range for tight rows and posters: "18–20 Mar", "28 Mar – 2 Apr", "30 Dec 2026 – 3 Jan 2027". */
export function fmtRangeCompact(start: string | null | undefined, end: string | null | undefined) {
  const s = toDate(start);
  const e = toDate(end);
  const f = (d: Date, p: string) => formatDate(d, p);
  const range = (a: string, b: string) => tr("units.dateRange", { start: a, end: b });
  if (!s && !e) return "";
  if (!s || !e) return f((s ?? e)!, "d MMM");
  if (s.getFullYear() !== e.getFullYear()) return range(f(s, "d MMM yyyy"), f(e, "d MMM yyyy"));
  if (s.getMonth() !== e.getMonth()) return range(f(s, "d MMM"), f(e, "d MMM"));
  if (s.getDate() === e.getDate()) return f(s, "d MMM");
  return `${f(s, "d")}–${f(e, "d MMM")}`;
}

/** `yyyy-MM-dd` for a Date (local). */
export function isoDate(d: Date) {
  return format(d, "yyyy-MM-dd");
}

export function todayIso() {
  return isoDate(new Date());
}

export function shiftIso(iso: string, days: number) {
  const d = toDate(iso);
  return d ? isoDate(addDays(d, days)) : iso;
}

export function daysBetween(start: string | null | undefined, end: string | null | undefined) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e) return 0;
  return Math.max(0, differenceInCalendarDays(e, s) + 1);
}

/** "9 days · 8 nights", counting both the day of arrival and the day of departure. Empty without both dates. */
export function stayLabel(start: string | null | undefined, end: string | null | undefined) {
  return daysNightsText(start, end);
}

/** Days planned in the itinerary, kept apart from the length of the stay: "9 days · 8 nights · 0 itinerary days". */
export function durationLabel(start: string | null | undefined, end: string | null | undefined, itineraryDays: number) {
  return [stayLabel(start, end), tr("units.itineraryDays", { count: itineraryDays })].filter(Boolean).join(" · ");
}

/** January…December in the interface language. */
export { monthNames };

/** Stands in for a date that is only part filled in. It fails the forms' date check, so it is refused rather than saved as no date. */
export const INCOMPLETE_DATE = "incomplete";

export type DateParts = { day: string; month: string; year: string };

export function splitDate(value: string | null | undefined): DateParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  return m ? { year: m[1]!, month: m[2]!, day: m[3]! } : { day: "", month: "", year: "" };
}

/** Days to offer for a month. Before a month or a year is chosen, the most a date could still need. */
export function daysInMonth(year: string, month: string) {
  return new Date(/^\d{4}$/.test(year) ? Number(year) : 2000, month ? Number(month) : 1, 0).getDate();
}

export function joinDate({ day, month, year }: DateParts) {
  if (!day && !month && !year) return "";
  return day && month && /^\d{4}$/.test(year) && Number(year) >= 1900 ? `${year}-${month}-${day}` : INCOMPLETE_DATE;
}

export function daysUntil(value: string | null | undefined, from: Date = new Date()) {
  const d = toDate(value);
  if (!d) return null;
  return differenceInCalendarDays(d, from);
}

export function datesInRange(start: string, end: string) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e || e < s) return [];
  return eachDayOfInterval({ start: s, end: e }).map(isoDate);
}

export function isOngoing(start: string | null | undefined, end: string | null | undefined, today = todayIso()) {
  if (!start || !end) return false;
  return start <= today && today <= end;
}

export function relative(value: string | null | undefined) {
  const d = toDate(value);
  return d ? fmtRelativeTime(d) : "";
}

/** "in 42 days", "tomorrow", "today", "3 days ago" */
export function countdownLabel(value: string | null | undefined) {
  const n = daysUntil(value);
  if (n === null) return "";
  return fmtRelativeDays(n);
}

/** "14:20" or "2:20 PM" from a "14:20:00" time, per Settings → Units & formats. */
export function fmtTime(value: string | null | undefined) {
  if (!value) return "";
  return fmtClock(value.slice(0, 5));
}

export function monthKey(value: string) {
  return value.slice(0, 7);
}

export function fmtMonth(key: string) {
  const d = toDate(`${key}-01`);
  // "LLLL" is the standalone month name ("декабрь 2026", not "декабря").
  return d ? formatDate(d, "LLLL yyyy") : key;
}

/** Milliseconds since 1970, for "N days ago" counts. A function so render code stays easy to read. */
export const epochMs = () => Date.now();
