"use client";
import { tr } from "@/lib/i18n";
import { useEffect, useSyncExternalStore } from "react";

/** Flights to watch: when online check-in opens and when the flight leaves (ms since epoch). */
export type CheckInWatch = { id: string; title: string; opens: number; departs: number; url: string };

const KEY = "atlas.checkin-notifications";
const SENT = "atlas.checkin-notified";
const listeners = new Set<() => void>();

/** The opt-in from Settings, kept in this browser only. */
export function useCheckInNotifications(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => localStorage.getItem(KEY) === "on",
    () => false,
  );
  const set = (value: boolean) => {
    localStorage.setItem(KEY, value ? "on" : "off");
    listeners.forEach((l) => l());
  };
  return [on, set];
}

const sent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * Shows a browser notification when a flight's online check-in opens, while the app is open in a tab.
 * Only after the opt-in in Settings and the browser's permission. Each flight is announced once.
 */
export function CheckInNotifier({ flights }: { flights: CheckInWatch[] }) {
  const [on] = useCheckInNotifications();
  useEffect(() => {
    if (!on || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const notify = (f: CheckInWatch) => {
      const done = sent();
      if (done.includes(f.id) || Date.now() >= f.departs) return;
      localStorage.setItem(SENT, JSON.stringify([...done, f.id].slice(-50)));
      const n = new Notification(tr("bookings.alerts.notificationTitle"), { body: f.title, tag: `checkin-${f.id}` });
      n.onclick = () => {
        window.open(f.url, "_blank", "noopener");
        n.close();
      };
    };
    const timers = flights.map((f) => {
      const wait = f.opens - Date.now();
      if (wait <= 0) {
        notify(f);
        return null;
      }
      // Timers past ~24 days overflow; the list only holds the next two days anyway.
      return wait < 2_147_000_000 ? setTimeout(() => notify(f), wait) : null;
    });
    return () => timers.forEach((t) => t && clearTimeout(t));
  }, [on, flights]);
  return null;
}
