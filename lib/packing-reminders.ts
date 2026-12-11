import { tr } from "@/lib/i18n";
/**
 * Packing reminders for Heads-up and browser notifications: from 3 days before departure "Start packing",
 * the day before "X items not packed", and in the last week "N things to buy".
 * Pure: server, browser and tests.
 */
import { packingStats } from "@/lib/packing";

import { planningPrefs } from "@/lib/format";

export type PackingReminder = {
  /** Stable per trip and day, so a notification goes out once. */
  id: string;
  kind: "start" | "day_before" | "buy";
  level: "warning" | "info";
  title: string;
  detail: string;
  href: string;
};

type Item = { packed: boolean; category?: string | null; to_buy?: boolean | null };

/** `left`: whole days from today to departure (0 = today). Nothing before 7 days out or after leaving. */
export function packingReminders({ tripId, left, items }: { tripId: string; left: number | null; items: Item[] }): PackingReminder[] {
  const startDays = planningPrefs().packingDays;
  if (left === null || left < 0 || left > Math.max(7, startDays) || !items.length) return [];
  const s = packingStats(items);
  const notPacked = s.total - s.packed;
  const href = `/packing?trip=${tripId}`;
  const when = left === 0 ? tr("packing.reminders.leaveToday") : left === 1 ? tr("packing.reminders.leaveTomorrow") : tr("packing.reminders.leaveIn", { days: left });
  const out: PackingReminder[] = [];
  if (notPacked > 0 && left <= 1) {
    out.push({ id: `${tripId}:day-before:${left}`, kind: "day_before", level: "warning", title: tr("lib.packingReminders.notPacked", { items: tr("units.items", { count: notPacked }) }), detail: when, href });
  } else if (notPacked > 0 && left <= startDays) {
    out.push({ id: `${tripId}:start:${left}`, kind: "start", level: "warning", title: tr("lib.packingReminders.startPackingLeft", { items: tr("units.items", { count: notPacked }) }), detail: when, href });
  }
  if (s.toBuy > 0) {
    out.push({ id: `${tripId}:buy:${left}`, kind: "buy", level: left <= 2 ? "warning" : "info", title: tr("packing.progress.toBuy", { count: tr("units.things", { count: s.toBuy }) }), detail: tr("packing.reminders.leaveInShopping", { when }), href: `${href}&view=shopping` });
  }
  return out;
}
