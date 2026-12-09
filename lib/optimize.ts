/**
 * "Optimize order": the flexible stops between fixed ones are put in the order that travels least, starting and
 * ending at the hotel, then the day is re-timed from its first flexible slot. Nearest neighbour then 2-opt is
 * plenty for a day's stops. Pure: browser and tests.
 */
import { haversineKm } from "@/lib/utils";
import { estimateMinutes } from "@/lib/day-schedule";
import { fromMinutes, toMinutes, type LatLng } from "@/lib/day-plan";

export type OptStop = {
  key: string;
  /** A booking, a fixed time, or nowhere on the map: stays where it is. */
  fixed: boolean;
  point: LatLng | null;
  /** Where the next leg starts (a ride's arrival). Defaults to `point`. */
  exit?: LatLng | null;
  start: string | null;
  /** Minutes the stop lasts; 60 when nothing says. */
  minutes: number | null;
};

const dist = (a: LatLng | null | undefined, b: LatLng | null | undefined) => (a && b ? haversineKm(a, b) : 0);

function tourKm(points: (LatLng | null)[], start: LatLng | null, end: LatLng | null): number {
  let km = 0;
  let at = start;
  for (const p of points) {
    km += dist(at, p);
    at = p ?? at;
  }
  return km + dist(at, end);
}

/** The order of `run` that travels least from `start` to `end`. */
export function bestOrder<T extends { point: LatLng | null }>(run: T[], start: LatLng | null, end: LatLng | null): T[] {
  if (run.length < 2) return [...run];
  // Nearest neighbour from the start.
  const left = [...run];
  const out: T[] = [];
  let at = start ?? left[0]!.point;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (dist(at, left[i]!.point) < dist(at, left[best]!.point)) best = i;
    const next = left.splice(best, 1)[0]!;
    out.push(next);
    at = next.point ?? at;
  }
  // 2-opt: reverse any stretch that makes the tour shorter, until none does.
  const cost = (list: T[]) => tourKm(list.map((x) => x.point), start, end);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const cand = [...out.slice(0, i), ...out.slice(i, j + 1).reverse(), ...out.slice(j + 1)];
        if (cost(cand) < cost(out) - 1e-9) {
          out.splice(0, out.length, ...cand);
          improved = true;
        }
      }
    }
  }
  return out;
}

export type Optimized = {
  order: string[];
  changed: boolean;
  beforeMinutes: number;
  afterMinutes: number;
  /** New times for the stops from the first flexible slot on: key → start and end. */
  times: Map<string, { start: string; end: string }>;
};

function travelMinutes(list: OptStop[], start: LatLng | null, end: LatLng | null, minutesFor: (a: LatLng, b: LatLng) => number): number {
  let sum = 0;
  let at = start;
  for (const s of list) {
    if (s.point && at) sum += minutesFor(at, s.point);
    at = s.exit ?? s.point ?? at;
  }
  if (at && end) sum += minutesFor(at, end);
  return sum;
}

/**
 * The day re-ordered: each run of flexible stops between fixed ones (and the hotel at both ends) in its shortest
 * order. `minutesFor` gives the travel time of a leg, from the routing cache when it has it.
 */
export function optimizeDay(
  stops: OptStop[],
  hotel: { start: LatLng | null; end: LatLng | null },
  minutesFor: (a: LatLng, b: LatLng) => number = (a, b) => estimateMinutes(haversineKm(a, b)),
): Optimized {
  const order: OptStop[] = [];
  let run: OptStop[] = [];
  let anchor: LatLng | null = hotel.start;
  const flush = (end: LatLng | null) => {
    const movable = run.filter((s) => s.point);
    const sorted = bestOrder(movable, anchor, end);
    // Flexible stops with no pin keep their slot inside the run.
    let k = 0;
    for (const s of run) order.push(s.point ? sorted[k++]! : s);
    run = [];
  };
  for (const s of stops) {
    if (s.fixed) {
      flush(s.point);
      order.push(s);
      anchor = s.exit ?? s.point ?? anchor;
    } else run.push(s);
  }
  flush(hotel.end);

  const before = travelMinutes(stops, hotel.start, hotel.end, minutesFor);
  const after = travelMinutes(order, hotel.start, hotel.end, minutesFor);
  const changed = order.some((s, i) => s.key !== stops[i]!.key);

  // Re-time from the first flexible stop: each starts when the one before ends plus the way there. Fixed ones keep their time.
  const times = new Map<string, { start: string; end: string }>();
  const firstFlexible = stops.findIndex((s) => !s.fixed);
  if (firstFlexible >= 0) {
    const slot = stops[firstFlexible]!.start ?? stops.slice(0, firstFlexible).reverse().find((s) => s.start)?.start ?? "10:00";
    let t = toMinutes(slot);
    let at: LatLng | null = null;
    let first = true;
    const startAt = order.indexOf(stops[firstFlexible]!) >= 0 ? Math.min(...order.map((s, i) => (s.fixed ? Infinity : i))) : 0;
    for (let i = 0; i < order.length; i++) {
      const s = order[i]!;
      if (i < startAt) {
        at = s.exit ?? s.point ?? at;
        continue;
      }
      if (s.fixed) {
        if (s.start) t = Math.max(t, toMinutes(s.start) + (s.minutes ?? 0));
        at = s.exit ?? s.point ?? at;
        continue;
      }
      // The first flexible slot already allows for the way there.
      if (at && s.point && !first) t += minutesFor(at, s.point);
      first = false;
      const len = s.minutes ?? 60;
      times.set(s.key, { start: fromMinutes(t), end: fromMinutes(t + len) });
      t += len;
      at = s.exit ?? s.point ?? at;
    }
  }
  return { order: order.map((s) => s.key), changed, beforeMinutes: Math.round(before), afterMinutes: Math.round(after), times };
}

/**
 * Auto-time: the day re-timed in its current order from its first start (09:00 when nothing has a time). Each
 * flexible stop starts when the one before ends plus the way there; fixed ones keep their time.
 */
export function sequentialTimes(stops: OptStop[], minutesFor: (a: LatLng, b: LatLng) => number = (a, b) => estimateMinutes(haversineKm(a, b))): Map<string, { start: string; end: string }> {
  const out = new Map<string, { start: string; end: string }>();
  const first = stops.find((s) => s.start)?.start ?? "09:00";
  let t = toMinutes(first);
  let at: LatLng | null = null;
  stops.forEach((s, i) => {
    const len = s.minutes ?? 60;
    if (s.fixed) {
      if (s.start) t = Math.max(t, toMinutes(s.start) + len);
    } else {
      if (i > 0 && at && s.point) t += minutesFor(at, s.point);
      out.set(s.key, { start: fromMinutes(t), end: fromMinutes(t + len) });
      t += len;
    }
    at = s.exit ?? s.point ?? at;
  });
  return out;
}
