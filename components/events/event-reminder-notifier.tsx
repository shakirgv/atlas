"use client";
import { tr } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { dueEventReminders, type EventReminderRow } from "@/actions/events";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import { dueNow } from "@/lib/events/model";
import { fmtClock } from "@/lib/format";

const SENT = "atlas.event-notified";
const POLL_MS = 5 * 60_000;

const sent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/** The wall time now ("YYYY-MM-DDTHH:MM") in the event's time zone, or the browser's when it has none. */
function wallNow(tz: string | null) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz ?? undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  } catch {
    return new Date().toISOString().slice(0, 16);
  }
}

/**
 * Browser notifications for Going and Booked events: the day before and 2 hours before, while Atlas is open, after
 * the same opt-in as the check-in reminders and the browser's permission. "Event reminders" in Settings → Notifications
 * turns them off.
 */
export function EventReminderNotifier() {
  const [on] = useCheckInNotifications();
  const [rows, setRows] = useState<EventReminderRow[]>([]);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const load = () => dueEventReminders().then((r) => alive && r.ok && setRows(r.data)).catch(() => null);
    load();
    const t = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [on]);
  useEffect(() => {
    if (!on || !rows.length || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const check = () => {
      const done = sent();
      const fresh = dueNow(rows, done, wallNow);
      if (!fresh.length) return;
      localStorage.setItem(SENT, JSON.stringify([...done, ...fresh.map((f) => f.id)].slice(-200)));
      for (const f of fresh) {
        const body = tr("events.reminderBody", { kind: f.kind === "day_before" ? (f.row.startTime ? "tomorrowAt" : "tomorrow") : "starts", time: f.row.startTime ? fmtClock(f.row.startTime) : "", city: f.row.cityName || "none" });
        const n = new Notification(f.row.title, { body, tag: `event-${f.id}` });
        n.onclick = () => {
          window.focus();
          window.location.href = f.row.href;
          n.close();
        };
      }
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [on, rows]);
  return null;
}
