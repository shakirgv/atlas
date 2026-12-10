"use client";
import { useEffect } from "react";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import { packingReminders, type PackingReminder } from "@/lib/packing-reminders";
import { usePacking } from "./store";

const SENT = "atlas.packing-notified";

const sent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * Browser notifications for packing reminders, after the same opt-in as the check-in ones (Settings →
 * Notifications) and the browser's permission. Each reminder goes out once a day, while Atlas is open.
 */
export function PackingReminderNotifier({ reminders }: { reminders: PackingReminder[] }) {
  const [on] = useCheckInNotifications();
  useEffect(() => {
    if (!on || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const done = sent();
    const fresh = reminders.filter((r) => !done.includes(r.id));
    if (!fresh.length) return;
    localStorage.setItem(SENT, JSON.stringify([...done, ...fresh.map((r) => r.id)].slice(-100)));
    for (const r of fresh) {
      const n = new Notification(r.title, { body: r.detail, tag: `packing-${r.id}` });
      n.onclick = () => {
        window.focus();
        window.location.href = r.href;
        n.close();
      };
    }
  }, [on, reminders]);
  return null;
}

/** On the Packing page: the reminders of the list on screen. */
export function PackingNotifier() {
  const { data, items } = usePacking();
  const left = data.trip.start ? Math.round((Date.parse(`${data.trip.start}T00:00:00Z`) - Date.parse(`${data.today}T00:00:00Z`)) / 86_400_000) : null;
  // Rebuilt on every change of the list; each id is only ever sent once, so re-running is harmless.
  return <PackingReminderNotifier reminders={packingReminders({ tripId: data.trip.id, left, items })} />;
}
