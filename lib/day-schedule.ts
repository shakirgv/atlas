import { tr } from "@/lib/i18n";
/**
 * Time on an itinerary day: the way between stops, what doesn't fit (overlaps, too little time to get there,
 * a place closed that day, a day too full) and the day's bar of blocks. Pure: server, browser and tests.
 */
import { bookingDate, isStayBooking } from "@/lib/timeline";
import { fromMinutes, toMinutes, type LatLng, type PlanBooking, type PlanEntry } from "@/lib/day-plan";
import { haversineKm } from "@/lib/utils";
import { fmtDistance } from "@/lib/format";

/* ------------------------------------------------------------------ */
/* The way between stops                                               */
/* ------------------------------------------------------------------ */

export type RouteMode = "pedestrian" | "car";
/** Up to this straight-line distance a leg is walked; beyond it, driven (car or taxi). */
export const WALK_MAX_KM = 2;
/** Stops further apart than this are in different cities: the ride between them is a stop of its own. */
export const MAX_LEG_KM = 150;

export const legMode = (km: number): RouteMode => (km <= WALK_MAX_KM ? "pedestrian" : "car");

const round5 = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
export const legKey = (from: LatLng, to: LatLng, mode: RouteMode) => `${round5(from)}>${round5(to)}:${mode}`;

export type RouteResult = { minutes: number; meters: number; /** [lng, lat] pairs. */ path: [number, number][] | null };

/** A straight-line guess when no routing answer is there: 5 km/h walking, 25 km/h in town traffic plus 5 minutes. */
export function estimateMinutes(km: number): number {
  return km <= WALK_MAX_KM ? Math.max(1, Math.round((km / 5) * 60)) : Math.round((km / 25) * 60) + 5;
}

export const OVERRIDE_MODES = ["walk", "metro", "taxi", "bus"] as const;
export type OverrideMode = (typeof OVERRIDE_MODES)[number];
export const OVERRIDE_LABEL: Record<OverrideMode, string> = { walk: "walk", metro: "by metro", taxi: "by taxi", bus: "by bus" };

/**
 * How long a way of getting there takes. Walking and taxi use the routing answer when there is one (a taxi adds
 * 5 minutes to be picked up); routing has no public transport, so metro and bus are worked out from the distance:
 * 10 minutes to the station, waiting and out again plus 30 km/h for the metro, 8 minutes plus 15 km/h for a bus.
 */
export function modeMinutes(mode: OverrideMode, km: number, routed: { walk?: number | null; car?: number | null } = {}): number {
  switch (mode) {
    case "walk":
      return routed.walk ?? Math.max(1, Math.round((km / 5) * 60));
    case "taxi":
      return (routed.car ?? Math.round((km / 25) * 60)) + 5;
    case "metro":
      return Math.round(10 + (km / 30) * 60);
    case "bus":
      return Math.round(8 + (km / 15) * 60);
  }
}

export type Leg = {
  /** The row this leg leads to. */
  toKey: string;
  fromKey: string | null;
  from: LatLng;
  to: LatLng;
  km: number;
  mode: RouteMode;
  key: string;
};

export type Connector = {
  minutes: number;
  meters: number | null;
  /** "walk", "by car/taxi", or the mode set by hand. */
  label: string;
  /** Set by hand on the stop. */
  manual: boolean;
  /** From the routing service, not a straight-line guess. */
  routed: boolean;
  mode: RouteMode | OverrideMode;
  /** The leg it stands for: a new way of getting there is worked out from it. */
  leg?: Pick<Leg, "from" | "to" | "km">;
};

/** The hotel booking for a date: the one slept in that night, else the one checked out of that morning. */
export function dayHotel<B extends PlanBooking>(bookings: B[], date: string | null): { night: B | null; morning: B | null } {
  if (!date) return { night: null, morning: null };
  const stays = bookings.filter((b) => isStayBooking(b) && b.status !== "cancelled");
  const night = stays.find((b) => (bookingDate(b.start_at) ?? "") <= date && date < (bookingDate(b.end_at) ?? "")) ?? null;
  const morning = stays.find((b) => (bookingDate(b.start_at) ?? "") < date && date <= (bookingDate(b.end_at) ?? "")) ?? null;
  return { night, morning };
}

type Located = { key: string; from: LatLng | null; to: LatLng | null; pin: LatLng | null };

/**
 * The day's legs, in order: from the hotel slept in (when there is one) through every row with a location,
 * and back to the hotel of the night. Rows without a location are stepped over.
 */
export function dayLegs(rows: Located[], hotel: { start: LatLng | null; end: LatLng | null } = { start: null, end: null }): Leg[] {
  const chain: { key: string | null; from: LatLng; to: LatLng }[] = [];
  if (hotel.start) chain.push({ key: null, from: hotel.start, to: hotel.start });
  for (const r of rows) {
    const from = r.from ?? r.pin;
    const to = r.to ?? r.pin;
    if (from && to) chain.push({ key: r.key, from, to });
  }
  if (hotel.end) chain.push({ key: "hotel:end", from: hotel.end, to: hotel.end });
  const legs: Leg[] = [];
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1]!;
    const b = chain[i]!;
    const km = haversineKm(a.to, b.from);
    if (km < 0.03 || km > MAX_LEG_KM) continue;
    const mode = legMode(km);
    legs.push({ toKey: b.key!, fromKey: a.key, from: a.to, to: b.from, km, mode, key: legKey(a.to, b.from, mode) });
  }
  return legs;
}

/** What the connector above a row says: the hand-set way, else the routed one, else a straight-line guess. */
export function connectorFor(leg: Leg, routes: Map<string, RouteResult | null>, override?: { travel_mode?: string | null; travel_minutes?: number | null } | null): Connector {
  const routed = routes.get(leg.key) ?? null;
  if (override?.travel_mode && (OVERRIDE_MODES as readonly string[]).includes(override.travel_mode)) {
    const mode = override.travel_mode as OverrideMode;
    const minutes = override.travel_minutes ?? routed?.minutes ?? estimateMinutes(leg.km);
    return { minutes, meters: routed?.meters ?? null, label: OVERRIDE_LABEL[mode], manual: true, routed: false, mode, leg: { from: leg.from, to: leg.to, km: leg.km } };
  }
  const minutes = routed?.minutes ?? estimateMinutes(leg.km);
  return { minutes, meters: routed?.meters ?? Math.round(leg.km * 1000), label: leg.mode === "pedestrian" ? "walk" : tr("itinerary.connector.byCar"), manual: false, routed: Boolean(routed), mode: leg.mode, leg: { from: leg.from, to: leg.to, km: leg.km } };
}

/** "650 m", "4.2 km". */
export function distanceLabel(meters: number): string {
  return fmtDistance(meters < 1000 ? (Math.round(meters / 10) * 10) / 1000 : meters / 1000, { digits: 1 });
}

/* ------------------------------------------------------------------ */
/* Opening hours                                                       */
/* ------------------------------------------------------------------ */

const DAY_WORDS: [RegExp, number][] = [
  [/^mon(day)?s?$/i, 0],
  [/^tue(s(day)?)?s?$/i, 1],
  [/^wed(nesday)?s?$/i, 2],
  [/^thu(r(s(day)?)?)?s?$/i, 3],
  [/^fri(day)?s?$/i, 4],
  [/^sat(urday)?s?$/i, 5],
  [/^sun(day)?s?$/i, 6],
];
const dayIndex = (w: string) => DAY_WORDS.find(([re]) => re.test(w.replace(/[.,:;]/g, "")))?.[1] ?? null;
export const WEEKDAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"] as const;

function daySpan(text: string): number[] | null {
  const m = /^([a-z]+)\s*[–-]\s*([a-z]+)$/i.exec(text.trim());
  if (m) {
    const a = dayIndex(m[1]!);
    const b = dayIndex(m[2]!);
    if (a === null || b === null) return null;
    const out: number[] = [];
    for (let d = a; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === b || out.length > 7) break;
    }
    return out;
  }
  const one = dayIndex(text.trim());
  return one === null ? null : [one];
}

/**
 * The weekdays (Monday = 0) a place's hours clearly say it is closed, or null when they don't say clearly.
 * Reads "closed Mon", "Mon closed", "Mon: closed", "Closed on Mondays and Tuesdays", and the app's own
 * "Mon–Fri 09:00–17:00, Sat 10:00–14:00" form, where a day left out is closed.
 */
export function closedDays(hours: string | null | undefined): Set<number> | null {
  const text = hours?.trim();
  if (!text) return null;
  const out = new Set<number>();
  for (const m of text.matchAll(/closed\s+(?:on\s+)?((?:[a-z]+(?:\s*(?:,|and|&|–|-)\s*)?)+)/gi)) {
    for (const part of m[1]!.split(/\s*(?:,|and|&)\s*/i)) for (const d of daySpan(part) ?? []) out.add(d);
  }
  for (const m of text.matchAll(/\b([a-z]{3,9}(?:\s*[–-]\s*[a-z]{3,9})?)\s*:?\s*closed\b/gi)) for (const d of daySpan(m[1]!) ?? []) out.add(d);
  if (out.size) return out;
  // The app's own format: every part is "<days> HH:MM–HH:MM".
  if (/^daily\b/i.test(text)) return null;
  const parts = text.split(/,\s*(?=[A-Z][a-z]{2})/);
  const open = new Set<number>();
  for (const p of parts) {
    const m = /^([A-Z][a-z]{2}(?:–[A-Z][a-z]{2})?)\s+\d{2}:\d{2}–\d{2}:\d{2}(?:,\s*\d{2}:\d{2}–\d{2}:\d{2})*$/.exec(p.trim());
    if (!m) return null;
    for (const d of daySpan(m[1]!) ?? []) open.add(d);
  }
  const closed = [0, 1, 2, 3, 4, 5, 6].filter((d) => !open.has(d));
  return closed.length && closed.length < 7 ? new Set(closed) : null;
}

/** Monday = 0 for a calendar date. */
export const weekday = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

/* ------------------------------------------------------------------ */
/* What doesn't fit                                                    */
/* ------------------------------------------------------------------ */

export type IssueFix = { kind: "move"; time: string } | { kind: "swap"; withKey: string } | { kind: "hint"; text: string };
export type Issue = { key: string; type: "overlap" | "tight" | "closed"; text: string; fixes: IssueFix[] };
export type DayIssues = { byKey: Map<string, Issue[]>; overloaded: { minutes: number } | null; count: number };

/** A day with more planned time than this (stops and travel) is overloaded. */
export const OVERLOAD_MINUTES = 10 * 60;

const ceil5 = (m: number) => Math.ceil(m / 5) * 5;

/**
 * Overlaps, too little time to get to the next stop, places closed that weekday, and an overloaded day. Each comes
 * with a fix: a time to move to, the stop to swap with, or a hint.
 */
export function dayIssues(entries: PlanEntry[], connectors: Map<string, Connector>, date: string | null): DayIssues {
  const byKey = new Map<string, Issue[]>();
  const add = (i: Issue) => byKey.set(i.key, [...(byKey.get(i.key) ?? []), i]);
  let prev: PlanEntry | null = null;
  for (const e of entries) {
    if (e.start && prev?.start) {
      const prevEnd = prev.end ?? prev.start;
      const travel = connectors.get(e.key)?.minutes ?? 0;
      const move: IssueFix = { kind: "move", time: fromMinutes(ceil5(toMinutes(prevEnd) + travel)) };
      const movable = Boolean(e.stop) && !e.locked;
      if (toMinutes(e.start) < toMinutes(prevEnd)) {
        const fixes: IssueFix[] = movable ? [move] : [];
        if (movable && prev.stop) fixes.push({ kind: "swap", withKey: prev.key });
        add({ key: e.key, type: "overlap", text: tr("itinerary.issues.overlap", { title: prev.title, time: prevEnd }), fixes });
      } else if (travel && toMinutes(e.start) - toMinutes(prevEnd) < travel) {
        const gap = toMinutes(e.start) - toMinutes(prevEnd);
        add({ key: e.key, type: "tight", text: tr("itinerary.issues.tight", { gap, travel }), fixes: movable ? [move] : [] });
      }
    }
    if (date && e.place?.opening_hours) {
      const closed = closedDays(e.place.opening_hours);
      const wd = weekday(date);
      if (closed?.has(wd)) add({ key: e.key, type: "closed", text: tr("itinerary.issues.closed", { place: e.place.name, weekday: WEEKDAY_NAMES[wd] }), fixes: [{ kind: "hint", text: tr("itinerary.issues.otherDay") }] });
    }
    if (e.start) prev = e;
  }
  const minutes = plannedDayMinutes(entries, connectors);
  const overloaded = minutes > OVERLOAD_MINUTES ? { minutes } : null;
  const count = [...byKey.values()].flat().length + (overloaded ? 1 : 0);
  return { byKey, overloaded, count };
}

/** Stops' lengths plus the travel between them, in minutes. */
export function plannedDayMinutes(entries: Pick<PlanEntry, "key" | "start" | "end">[], connectors: Map<string, Connector>): number {
  let sum = 0;
  for (const e of entries) if (e.start && e.end && toMinutes(e.end) > toMinutes(e.start)) sum += toMinutes(e.end) - toMinutes(e.start);
  for (const c of connectors.values()) sum += c.minutes;
  return sum;
}

/* ------------------------------------------------------------------ */
/* The day bar                                                         */
/* ------------------------------------------------------------------ */

export type BarBlock = { key: string; kind: "stop" | "travel"; from: number; to: number; color?: string; title: string };

/** Blocks for stops and travel on a 07:00–24:00 scale, widened when the day starts earlier or ends later. */
export function dayBar(entries: PlanEntry[], connectors: Map<string, Connector>, colorOf: (e: PlanEntry) => string): { start: number; end: number; blocks: BarBlock[] } {
  const blocks: BarBlock[] = [];
  let lo = 7 * 60;
  let hi = 24 * 60;
  let prevEnd: number | null = null;
  for (const e of entries) {
    if (!e.start) continue;
    const s = toMinutes(e.start);
    const end = e.end && toMinutes(e.end) > s ? toMinutes(e.end) : s + 15;
    const travel = connectors.get(e.key)?.minutes;
    if (travel && prevEnd !== null) blocks.push({ key: `travel:${e.key}`, kind: "travel", from: prevEnd, to: Math.min(prevEnd + travel, 24 * 60), title: tr("itinerary.calendarView.minTravel", { travel }) });
    blocks.push({ key: e.key, kind: "stop", from: s, to: end, color: colorOf(e), title: `${e.start}${e.end ? `–${e.end}` : ""} ${e.title}` });
    lo = Math.min(lo, Math.floor(s / 60) * 60);
    hi = Math.max(hi, Math.ceil(end / 60) * 60);
    prevEnd = end;
  }
  return { start: lo, end: Math.min(hi, 24 * 60), blocks };
}
