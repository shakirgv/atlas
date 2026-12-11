import { tr } from "@/lib/i18n";
/**
 * World clocks: home, the city I'm in, the next city and up to 3 zones of my own, with DST-aware offsets
 * from home, and a call planner that shows one moment in every zone. Pure: server, browser and tests.
 */
import { isValidTimeZone, offsetMinutesAt, wallTimeToUtc, zoneCity } from "@/lib/timezones";

export type ClockRole = "home" | "current" | "next" | "custom";
export type WorldClock = { tz: string; label: string; role: ClockRole };
export type ClockCity = { name: string; tz: string | null | undefined; arrive: string | null | undefined; depart: string | null | undefined };

/** The city of today (arrived, not yet left) and the next one to arrive in that is in another zone. */
export function currentAndNext(cities: ClockCity[], today: string): { current: ClockCity | null; next: ClockCity | null } {
  const timed = cities.filter((c) => c.tz && c.arrive).sort((a, b) => a.arrive!.localeCompare(b.arrive!));
  const current = timed.filter((c) => c.arrive! <= today && (!c.depart || today < c.depart)).at(-1) ?? null;
  const next = timed.find((c) => c.arrive! > today && c.tz !== current?.tz) ?? null;
  return { current, next };
}

/** Home first, then the current and next cities, then my own zones; a zone already shown is not repeated. */
export function worldClocks({ home, cities, today, custom }: { home: { tz: string | null; city: string | null }; cities: ClockCity[]; today: string; custom: { tz: string; label: string }[] }): WorldClock[] {
  const out: WorldClock[] = [];
  const add = (tz: string | null | undefined, label: string, role: ClockRole) => {
    if (!tz || !isValidTimeZone(tz) || out.some((c) => c.tz === tz)) return;
    out.push({ tz, label: label || zoneCity(tz), role });
  };
  add(home.tz, home.city ?? zoneCity(home.tz), "home");
  const { current, next } = currentAndNext(cities, today);
  if (current) add(current.tz, current.name, "current");
  if (next) add(next.tz, next.name, "next");
  for (const z of custom) add(z.tz, z.label, "custom");
  return out;
}

/** Minutes this zone is ahead of home right now (negative = behind), DST included. */
export function offsetFromHome(tz: string, homeTz: string | null, at: Date): number {
  if (!homeTz) return 0;
  return offsetMinutesAt(tz, at) - offsetMinutesAt(homeTz, at);
}

/** "+1h", "−4h", "+5h 30m", or "same time". */
export function offsetLabel(minutes: number): string {
  if (!minutes) return tr("clocks.sameTime");
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${minutes > 0 ? "+" : "−"}${h}h${m ? ` ${m}m` : ""}`;
}

/** Waking hours for the call planner: 08:00 to 22:00 local. */
export const AWAKE_FROM = 8;
export const AWAKE_TO = 22;

export type CallSlot = { tz: string; label: string; time: string; date: string; awake: boolean; dayShift: number };

/** A call at `time` on `date` in `fromTz`: the same moment in every clock, and whether it's waking hours there. */
export function callAcross(clocks: WorldClock[], fromTz: string, date: string, time: string): CallSlot[] {
  const moment = wallTimeToUtc(`${date}T${time}`, fromTz);
  return clocks.map((c) => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: c.tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(moment);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
    const localDate = `${get("year")}-${get("month")}-${get("day")}`;
    const hour = Number(get("hour"));
    return {
      tz: c.tz,
      label: c.label,
      time: `${get("hour")}:${get("minute")}`,
      date: localDate,
      awake: hour >= AWAKE_FROM && hour < AWAKE_TO,
      dayShift: Math.round((Date.parse(`${localDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000),
    };
  });
}

/** Hours of `date` in `fromTz` when it's waking hours in every clock, as "HH:00". */
export function goodCallHours(clocks: WorldClock[], fromTz: string, date: string): string[] {
  const hours: string[] = [];
  for (let h = 0; h < 24; h++) {
    const time = `${String(h).padStart(2, "0")}:00`;
    if (callAcross(clocks, fromTz, date, time).every((s) => s.awake)) hours.push(time);
  }
  return hours;
}
