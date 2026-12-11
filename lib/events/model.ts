import { tr } from "@/lib/i18n";
/** Events: public holidays, Ticketmaster, AI-found and my own. Pure and safe on the client. */
import { nameSimilarity } from "@/lib/duplicates";
import { compareText } from "@/lib/format";

export const EVENT_CATEGORIES = ["holiday", "festival", "concert", "sport", "exhibition", "market", "other"] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_SOURCES = ["holiday", "ticketmaster", "ai", "manual"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

export const EVENT_STATUSES = ["suggested", "interested", "going", "booked", "dismissed"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const CATEGORY_LABEL: Record<EventCategory, string> = { get holiday() { return tr("events.categories.holiday"); }, get festival() { return tr("events.categories.festival"); }, get concert() { return tr("events.categories.concert"); }, get sport() { return tr("events.categories.sport"); }, get exhibition() { return tr("events.categories.exhibition"); }, get market() { return tr("events.categories.market"); }, get other() { return tr("events.categories.other"); } };
export const SOURCE_BADGE: Record<EventSource, string> = { get holiday() { return tr("events.sources.holiday"); }, get ticketmaster() { return tr("events.sources.ticketmaster"); }, get ai() { return tr("events.sources.ai"); }, get manual() { return tr("events.sources.manual"); } };
export const STATUS_LABEL: Record<EventStatus, string> = { get suggested() { return tr("events.statuses.suggested"); }, get interested() { return tr("events.statuses.interested"); }, get going() { return tr("events.statuses.going"); }, get booked() { return tr("events.statuses.booked"); }, get dismissed() { return tr("events.statuses.dismissed"); } };

export const HOLIDAY_TIP = "Shops, museums and transport may have different hours";

export type EventView = {
  id: string;
  title: string;
  category: EventCategory;
  startDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  tz: string | null;
  countryCode: string | null;
  tripId: string | null;
  cityId: string | null;
  venue: string | null;
  placeId: string | null;
  url: string | null;
  price: number | null;
  currency: string | null;
  source: EventSource;
  sources: { url: string; title: string | null }[];
  status: EventStatus;
  notes: string | null;
  itineraryItemId: string | null;
  bookingId: string | null;
};

export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Does the event run on this date? */
export function onDate(e: Pick<EventView, "startDate" | "endDate">, date: string) {
  return date >= e.startDate && date <= (e.endDate ?? e.startDate);
}

/** Events by date, earliest first; a multi-day event is listed under its first day. Holidays come first in a day. */
export function groupByDate<T extends Pick<EventView, "startDate" | "startTime" | "category" | "title">>(events: T[]): { date: string; events: T[] }[] {
  const sorted = [...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.category === "holiday" ? -1 : b.category === "holiday" ? 1 : 0) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || compareText(a.title, b.title));
  const out: { date: string; events: T[] }[] = [];
  for (const e of sorted) {
    const last = out.at(-1);
    if (last?.date === e.startDate) last.events.push(e);
    else out.push({ date: e.startDate, events: [e] });
  }
  return out;
}

export type TimedStop = { id: string; title: string; date: string | null; start: string | null; end: string | null; durationMinutes?: number | null };

/**
 * Itinerary stops a Going event overlaps on its first day (same rule as the itinerary: one starts before the other
 * ends). An event without a start time doesn't conflict; without an end it is taken as 2 hours.
 */
export function eventConflicts(e: Pick<EventView, "startDate" | "startTime" | "endTime" | "itineraryItemId">, stops: TimedStop[]): TimedStop[] {
  if (!e.startTime) return [];
  const s = minutes(e.startTime);
  const end = e.endTime && minutes(e.endTime) > s ? minutes(e.endTime) : s + 120;
  return stops.filter((st) => {
    if (st.id === e.itineraryItemId || st.date !== e.startDate || !st.start) return false;
    const a = minutes(st.start);
    const b = st.end ? minutes(st.end) : a + (st.durationMinutes ?? 60);
    return a < end && s < b;
  });
}

/** The same event already saved: a similar title on the same date in the same city (or country). */
export function isSameEvent(a: Pick<EventView, "title" | "startDate" | "cityId" | "countryCode">, b: Pick<EventView, "title" | "startDate" | "cityId" | "countryCode">) {
  if (a.startDate !== b.startDate) return false;
  if (a.cityId && b.cityId ? a.cityId !== b.cityId : (a.countryCode ?? "") !== (b.countryCode ?? "")) return false;
  const sim = nameSimilarity(a.title, b.title);
  return sim >= 0.6 || (sim >= 0.4 && (a.title.toLowerCase().includes(b.title.toLowerCase()) || b.title.toLowerCase().includes(a.title.toLowerCase())));
}

/** Going events' reminders: the day before (from 09:00) and 2 hours before a timed start. Times are the event's local wall time. */
export function reminderMoments(e: Pick<EventView, "id" | "startDate" | "startTime">): { id: string; kind: "day_before" | "two_hours"; at: string }[] {
  const prev = new Date(`${e.startDate}T00:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  const out: { id: string; kind: "day_before" | "two_hours"; at: string }[] = [{ id: `${e.id}:day`, kind: "day_before", at: `${prev.toISOString().slice(0, 10)}T09:00` }];
  if (e.startTime) {
    const d = new Date(`${e.startDate}T${hhmm(e.startTime)}:00Z`);
    d.setUTCMinutes(d.getUTCMinutes() - 120);
    out.push({ id: `${e.id}:2h`, kind: "two_hours", at: d.toISOString().slice(0, 16) });
  }
  return out;
}

/** What a reminder needs of a Going event (the browser notifier gets these from the server). */
export type ReminderRow = { id: string; title: string; startDate: string; startTime: string | null; tz: string | null; cityName: string | null; href: string };

/** Reminders that are due now: past their moment and before the event starts. */
export function dueNow(rows: ReminderRow[], done: string[], now: (tz: string | null) => string) {
  return rows.flatMap((r) => {
    const t = now(r.tz);
    const start = `${r.startDate}T${r.startTime ?? "23:59"}`;
    return reminderMoments({ id: r.id, startDate: r.startDate, startTime: r.startTime })
      .filter((m) => !done.includes(m.id) && m.at <= t && t < start)
      .map((m) => ({ ...m, row: r }));
  });
}
