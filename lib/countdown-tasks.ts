import { tr } from "@/lib/i18n";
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
  { id: "insurance", daysBefore: 30, get label() { return tr("dashboard.countdownTasks.insurance"); }, href: "/documents" },
  { id: "passport-visa", daysBefore: 30, get label() { return tr("dashboard.countdownTasks.passportVisa"); }, href: "/documents?tab=entry" },
  { id: "bank", daysBefore: 30, get label() { return tr("dashboard.countdownTasks.bank"); } },
  { id: "confirm-bookings", daysBefore: 14, get label() { return tr("dashboard.countdownTasks.confirmBookings"); }, href: "/bookings" },
  { id: "offline-maps", daysBefore: 14, get label() { return tr("dashboard.countdownTasks.offlineMaps"); } },
  { id: "cash", daysBefore: 7, get label() { return tr("dashboard.countdownTasks.cash"); }, href: "/budget?tab=cash" },
  { id: "start-packing", daysBefore: 7, get label() { return tr("dashboard.countdownTasks.startPacking"); }, href: "/packing" },
  { id: "check-in", daysBefore: 1, get label() { return tr("dashboard.countdownTasks.checkIn"); }, href: "/bookings" },
  { id: "power-banks", daysBefore: 1, get label() { return tr("dashboard.countdownTasks.powerBanks"); } },
  { id: "tickets", daysBefore: 1, get label() { return tr("dashboard.countdownTasks.tickets"); }, href: "/bookings" },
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
