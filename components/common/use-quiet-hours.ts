"use client";
import { useSyncExternalStore } from "react";
import { inQuietHours, type Prefs } from "@/lib/prefs";

/** "HH:MM" now in a time zone (the browser's own when it is missing or unknown). */
function clockIn(zone: string | null) {
  const opts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  try {
    return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: zone ?? undefined }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-GB", opts).format(new Date());
  }
}

const subscribe = (cb: () => void) => {
  const t = window.setInterval(cb, 60_000);
  return () => window.clearInterval(t);
};

/**
 * True during quiet hours (Settings → Notifications), in the current trip city's time zone, else home
 * time. Browser notifications wait until it's over; Heads-up on the page is unaffected.
 */
export function useQuietHours(quiet: Prefs["quiet"] | undefined, zone: string | null) {
  return useSyncExternalStore(
    subscribe,
    () => Boolean(quiet && inQuietHours(quiet, clockIn(zone))),
    () => false,
  );
}
