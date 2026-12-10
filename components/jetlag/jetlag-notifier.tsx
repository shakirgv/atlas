"use client";
import { useEffect } from "react";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import type { JetLagReminder } from "@/lib/jetlag-legs";

const SENT = "atlas.jetlag-notified";

const sent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * Today's jet lag step as a browser notification, after the same opt-in as the other reminders (Settings →
 * Notifications) and the browser's permission. The dashboard passes null during quiet hours or when the
 * "Jet lag plan" type is off, so nothing goes out then. Each plan day is sent once.
 */
export function JetLagNotifier({ reminder }: { reminder: JetLagReminder | null }) {
  const [on] = useCheckInNotifications();
  useEffect(() => {
    if (!reminder || !on || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const done = sent();
    if (done.includes(reminder.id)) return;
    localStorage.setItem(SENT, JSON.stringify([...done, reminder.id].slice(-60)));
    const n = new Notification(reminder.title, { body: reminder.detail, tag: `jetlag-${reminder.id}` });
    n.onclick = () => {
      window.focus();
      window.location.href = reminder.href;
      n.close();
    };
  }, [on, reminder]);
  return null;
}
