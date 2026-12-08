import { differenceInCalendarDays } from "date-fns";
import { toDate } from "@/lib/dates";

export type CountdownTask = {
  /** Saved with the trip when ticked off, so keep it stable if you reword the label. */
  id: string;
  /** Due this many days before departure. */
  daysBefore: number;
  label: string;
  href?: string;
};

/** Edit freely: add, remove or reword tasks here. */
export const COUNTDOWN_TASKS: CountdownTask[] = [
  { id: "insurance", daysBefore: 30, label: "Buy travel insurance", href: "/documents" },
  { id: "passport-visa", daysBefore: 30, label: "Check passport and visa rules", href: "/documents?tab=entry" },
  { id: "bank", daysBefore: 30, label: "Tell the bank about the trip" },
  { id: "confirm-bookings", daysBefore: 14, label: "Confirm all bookings", href: "/bookings" },
  { id: "offline-maps", daysBefore: 14, label: "Download offline maps" },
  { id: "cash", daysBefore: 7, label: "Exchange some cash", href: "/budget?tab=cash" },
  { id: "start-packing", daysBefore: 7, label: "Start packing", href: "/packing" },
  { id: "check-in", daysBefore: 1, label: "Check in online", href: "/bookings" },
  { id: "power-banks", daysBefore: 1, label: "Charge power banks" },
  { id: "tickets", daysBefore: 1, label: "Print or save tickets", href: "/bookings" },
];

export type CountdownItem = CountdownTask & { done: boolean; state: "overdue" | "today" | "upcoming"; inDays: number };

/**
 * What to show before departure: everything already due, plus the next task that isn't due yet.
 * Empty once the trip has started.
 */
export function countdownItems(departure: string | null, today: string, done: string[], tasks = COUNTDOWN_TASKS): CountdownItem[] {
  const from = toDate(today);
  const to = toDate(departure);
  if (!from || !to) return [];
  const left = differenceInCalendarDays(to, from);
  if (left < 0) return [];
  const items = [...tasks]
    .sort((a, b) => b.daysBefore - a.daysBefore)
    .map((t): CountdownItem => ({ ...t, done: done.includes(t.id), inDays: left - t.daysBefore, state: left < t.daysBefore ? "overdue" : left === t.daysBefore ? "today" : "upcoming" }));
  const next = items.find((t) => t.state === "upcoming" && !t.done);
  return items.filter((t) => t.state !== "upcoming" || t === next || t.done);
}

/** Share of all tasks ticked off, 0 to 1. */
export function countdownProgress(done: string[], tasks = COUNTDOWN_TASKS) {
  return tasks.length ? tasks.filter((t) => done.includes(t.id)).length / tasks.length : 0;
}
