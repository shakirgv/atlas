import { tr } from "@/lib/i18n";
/**
 * "How was Day 3 · Moscow?": from 19:00 in the trip city's time zone, each trip day without a memory
 * gets a prompt on the Dashboard and at the top of Memories. The server lists the candidate days; the
 * browser picks the one whose evening has begun, so the hour is right wherever I am.
 */

export const PROMPT_HOUR = 19;

export type PromptDay = {
  tripId: string;
  date: string;
  /** Day N of the trip. */
  dayNumber: number;
  dayId: string | null;
  countryId: string | null;
  cityId: string | null;
  cityName: string | null;
  /** IANA zone of the city; the browser's own zone when unknown. */
  tz: string | null;
  /** The itinerary day's title, offered as the memory's title. */
  dayTitle: string | null;
  /** What was on the day: done stops first. */
  places: { name: string; done: boolean }[];
  hasMemory: boolean;
  skipped: boolean;
};

/** Local date and hour in a zone. A bad zone falls back to the browser's. */
export function localClock(now: Date, tz: string | null | undefined): { date: string; hour: number } {
  const read = (zone?: string) => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
  };
  try {
    return read(tz ?? undefined);
  } catch {
    return read();
  }
}

/** The day to ask about now, or null: a trip day whose local date is today, past 19:00, with no memory and not skipped. */
export function pickPromptDay(days: PromptDay[], now: Date, override?: { date: string; hour: number } | null, hour: number = PROMPT_HOUR): PromptDay | null {
  for (const d of days) {
    if (d.hasMemory || d.skipped) continue;
    const local = override ?? localClock(now, d.tz);
    if (local.date === d.date && local.hour >= hour) return d;
  }
  return null;
}

/** "How was Day 3 · Moscow?" */
export const promptTitle = (d: Pick<PromptDay, "dayNumber" | "cityName">) => (d.cityName ? tr("memories.prompt.titleCity", { day: d.dayNumber, city: d.cityName }) : tr("memories.prompt.title", { day: d.dayNumber }));

/** The text the composer starts with: one bullet per stop, done ones first. */
export function promptBody(d: Pick<PromptDay, "places">) {
  return d.places.map((p) => `- ${p.name}`).join("\n");
}

/**
 * A fixed wall-clock time in the trip city, for testing the prompt: `?now=2027-01-20T19:30` on the page,
 * or the same value in localStorage under `atlas.now`. Null when neither is set or valid.
 */
export function promptOverride(): { date: string; hour: number } | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = new URL(window.location.href).searchParams.get("now") ?? window.localStorage.getItem("atlas.now");
  } catch {
    return null;
  }
  const m = raw?.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}))?/);
  return m ? { date: m[1]!, hour: m[2] ? Number(m[2]) : 0 } : null;
}
