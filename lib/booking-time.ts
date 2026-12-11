import { tr } from "@/lib/i18n";
/**
 * Booking times: start_at / end_at are local wall-clock times ("2027-02-14T08:05"), each in the zone of its
 * own endpoint. Durations, ordering and reminders convert to UTC; what is shown stays local.
 * Pure: server, browser and tests.
 */
import { wallTimeToUtc, zoneCity } from "@/lib/timezones";

/** The longest flight there is is under 19h; past 20h the times are almost surely wrong. */
export const MAX_FLIGHT_MINUTES = 20 * 60;

const timed = (v: string | null | undefined): v is string => Boolean(v && v.length >= 16);

/** "Baku time". Empty without a zone. */
export const zoneLabel = (tz: string | null | undefined) => (tz ? tr("countries.detail.zoneTime", { city: zoneCity(tz) }) : "");

/** The UTC moment of a local wall time in a zone; null without a time. */
export function utcOf(local: string | null | undefined, tz: string | null | undefined): Date | null {
  if (!local || local.length < 10) return null;
  return wallTimeToUtc(local.length >= 16 ? local.slice(0, 16) : `${local.slice(0, 10)}T00:00`, tz);
}

/** "2h 25m", "45m", "1d 3h". */
export function fmtMinutes(mins: number): string {
  const abs = Math.abs(Math.round(mins));
  const d = Math.floor(abs / 1440);
  const h = Math.floor((abs % 1440) / 60);
  const m = abs % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Calendar days from one local date to the other ("+1" when you land the next day). */
export function dayShift(start: string | null | undefined, end: string | null | undefined): number {
  if (!start || !end) return 0;
  const a = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10));
  const b = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10));
  const n = Math.round((b - a) / 86_400_000);
  return Number.isFinite(n) ? n : 0;
}

/** Real minutes between two local times in their own zones, or null when one isn't timed. */
export function spanMinutes(start: string | null | undefined, startTz: string | null | undefined, end: string | null | undefined, endTz: string | null | undefined): number | null {
  if (!timed(start) || !timed(end)) return null;
  const a = utcOf(start, startTz)!;
  const b = utcOf(end, endTz)!;
  return Math.round((b.getTime() - a.getTime()) / 60_000);
}

/** "~2.5h", "2h 30m", "about 3 hours", "90 min" in a leg note → minutes. */
export function noteMinutes(note: string | null | undefined): number | null {
  if (!note) return null;
  const t = note.toLowerCase().replace(",", ".");
  const hm = t.match(/(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?\s*(?:(\d{1,2})\s*m(?:in(?:utes?)?)?)?/);
  if (hm) return Math.round(Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0));
  const m = t.match(/(\d{2,4})\s*m(?:in(?:utes?)?)?\b/);
  return m ? Number(m[1]) : null;
}

export type TimeCheck = { minutes: number; text: string } | null;

/**
 * A warning when the times can't be right: arrival before departure, a flight over 20h, or far from the
 * duration noted on the leg (more than 30 minutes and 20% off).
 */
export function timeCheck({ type, minutes, expected }: { type: string; minutes: number | null; expected?: number | null }): TimeCheck {
  if (minutes == null) return null;
  const text = tr(minutes < 0 ? "bookings.card.checkTimesNegative" : "bookings.card.checkTimes", { duration: fmtMinutes(minutes) });
  if (minutes < 0) return { minutes, text };
  if (type === "flight" && minutes > MAX_FLIGHT_MINUTES) return { minutes, text };
  if (expected && expected > 0) {
    const off = Math.abs(minutes - expected);
    if (off > 30 && off > expected * 0.2) return { minutes, text };
  }
  return null;
}

/** The moment a booking starts, for sorting and reminders. Untimed dates count from midnight. */
export function startUtc(b: { start_at: string | null; end_at: string | null }, startTz: string | null | undefined): Date | null {
  return utcOf(b.start_at ?? b.end_at, startTz);
}

/** "08:05" from a local timestamp. */
export const clock = (iso: string | null | undefined) => (timed(iso) ? iso.slice(11, 16) : null);
