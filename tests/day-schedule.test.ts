import { describe, expect, it } from "vitest";
import { closedDays, connectorFor, modeMinutes, dayBar, dayHotel, dayIssues, dayLegs, distanceLabel, estimateMinutes, legMode, type Connector } from "@/lib/day-schedule";
import { planDay, type PlanPlace, type PlanStop } from "@/lib/day-plan";
import { optimizeDay, sequentialTimes } from "@/lib/optimize";

const RED_SQUARE = { lat: 55.7539, lng: 37.6208 };
const GUM = { lat: 55.7547, lng: 37.6215 };
const SPARROW_HILLS = { lat: 55.7105, lng: 37.5532 };

let n = 0;
const stop = (title: string, start: string | null, end: string | null, extra: Partial<PlanStop> = {}): PlanStop => ({
  id: `s${++n}`,
  day_id: "d",
  title,
  type: "activity",
  start_time: start,
  end_time: end,
  done: false,
  order_index: n,
  place_id: null,
  notes: null,
  ...extra,
});

describe("the way between stops", () => {
  it("walks up to 2 km and drives beyond", () => {
    expect(legMode(0.65)).toBe("pedestrian");
    expect(legMode(4.2)).toBe("car");
  });

  it("chains the day from the hotel, skipping rows with no location and rides between cities", () => {
    const legs = dayLegs(
      [
        { key: "a", pin: RED_SQUARE, from: RED_SQUARE, to: RED_SQUARE },
        { key: "b", pin: null, from: null, to: null },
        { key: "c", pin: SPARROW_HILLS, from: SPARROW_HILLS, to: SPARROW_HILLS },
        { key: "spb", pin: { lat: 59.93, lng: 30.36 }, from: { lat: 59.93, lng: 30.36 }, to: { lat: 59.93, lng: 30.36 } },
      ],
      { start: GUM, end: null },
    );
    expect(legs.map((l) => [l.fromKey, l.toKey, l.mode])).toEqual([
      [null, "a", "pedestrian"],
      ["a", "c", "car"],
    ]);
  });

  it("says walk or car/taxi, and prefers what was set by hand", () => {
    const [leg] = dayLegs([
      { key: "a", pin: RED_SQUARE, from: RED_SQUARE, to: RED_SQUARE },
      { key: "b", pin: SPARROW_HILLS, from: SPARROW_HILLS, to: SPARROW_HILLS },
    ]);
    const routes = new Map([[leg!.key, { minutes: 14, meters: 4200, path: null }]]);
    expect(connectorFor(leg!, routes)).toMatchObject({ minutes: 14, meters: 4200, label: "by car/taxi", routed: true });
    expect(connectorFor(leg!, new Map())).toMatchObject({ minutes: estimateMinutes(leg!.km), routed: false });
    expect(connectorFor(leg!, routes, { travel_mode: "metro", travel_minutes: 20 })).toMatchObject({ minutes: 20, label: "by metro", manual: true });
    expect(distanceLabel(650)).toBe("650 m");
    expect(distanceLabel(4200)).toBe("4.2 km");
  });

  it("finds the hotel slept in and the one checked out of", () => {
    const hotel = { id: "h", type: "hotel", title: "Moscow hotel", from_label: null, to_label: null, start_at: "2027-02-10T14:00", end_at: "2027-02-14T12:00", confirmation_no: null, status: "booked", city_id: null };
    expect(dayHotel([hotel], "2027-02-10")).toEqual({ night: hotel, morning: null });
    expect(dayHotel([hotel], "2027-02-12")).toEqual({ night: hotel, morning: hotel });
    expect(dayHotel([hotel], "2027-02-14")).toEqual({ night: null, morning: hotel });
  });
});

describe("opening hours", () => {
  it("reads simple closed days and says nothing when unsure", () => {
    expect([...(closedDays("Closed Mon") ?? [])]).toEqual([0]);
    expect([...(closedDays("10:00–18:00, Mon closed") ?? [])]).toEqual([0]);
    expect([...(closedDays("Closed on Mondays and Tuesdays") ?? [])].sort()).toEqual([0, 1]);
    expect([...(closedDays("Mon–Fri 09:00–17:00, Sat 10:00–14:00") ?? [])]).toEqual([6]);
    expect(closedDays("Daily 09:00–18:00")).toBeNull();
    expect(closedDays("Usually open, check the website")).toBeNull();
  });
});

describe("what doesn't fit", () => {
  const conn = (key: string, minutes: number): [string, Connector] => [key, { minutes, meters: null, label: "walk", manual: false, routed: true, mode: "pedestrian" }];

  it("flags an overlap, too little time to get there, and a closed place, each with a fix", () => {
    const museum: PlanPlace = { id: "pm", name: "Pushkin Museum", category: "museum", city_id: "m", lat: 1, lng: 1, opening_hours: "Closed Mon" };
    const stops = [stop("Kremlin", "10:00", "12:00"), stop("Lunch", "11:30", "12:30"), stop("Pushkin Museum", "12:40", "14:00", { place_id: "pm" })];
    const entries = planDay({ day: { id: "d", date: "2027-02-15", city_id: "m" }, stops, bookings: [], places: [museum] });
    const connectors = new Map([conn(entries[2]!.key, 20)]);
    const issues = dayIssues(entries, connectors, "2027-02-15");
    const lunch = issues.byKey.get(entries[1]!.key)!;
    expect(lunch[0]).toMatchObject({ type: "overlap", fixes: [{ kind: "move", time: "12:00" }, { kind: "swap", withKey: entries[0]!.key }] });
    const types = issues.byKey.get(entries[2]!.key)!.map((i) => i.type);
    expect(types).toEqual(["tight", "closed"]);
    expect(issues.byKey.get(entries[2]!.key)![0]!.fixes).toEqual([{ kind: "move", time: "12:50" }]);
    expect(issues.count).toBe(3);
  });

  it("calls a day over ten hours with travel overloaded", () => {
    const entries = planDay({ day: { id: "d", date: null, city_id: null }, stops: [stop("A", "08:00", "13:00"), stop("B", "13:30", "18:30")], bookings: [], places: [] });
    expect(dayIssues(entries, new Map([conn(entries[1]!.key, 30)]), null).overloaded).toEqual({ minutes: 630 });
  });

  it("lays the day out from 07:00 to midnight, wider when needed", () => {
    const entries = planDay({ day: { id: "d", date: null, city_id: null }, stops: [stop("Sunrise", "05:30", "06:30"), stop("Walk", "07:00", "08:00")], bookings: [], places: [] });
    const bar = dayBar(entries, new Map([conn(entries[1]!.key, 15)]), () => "red");
    expect(bar.start).toBe(5 * 60);
    expect(bar.end).toBe(24 * 60);
    expect(bar.blocks.map((b) => b.kind)).toEqual(["stop", "travel", "stop"]);
  });
});

describe("Optimize order", () => {
  const A = { lat: 55.75, lng: 37.6 };
  const B = { lat: 55.75, lng: 37.7 };
  const C = { lat: 55.75, lng: 37.65 };

  it("visits flexible stops in the shortest order, keeps fixed ones and re-times from the first flexible slot", () => {
    const r = optimizeDay(
      [
        { key: "a", fixed: false, point: A, start: "10:00", minutes: 60 },
        { key: "b", fixed: false, point: B, start: "11:30", minutes: 60 },
        { key: "c", fixed: false, point: C, start: "13:00", minutes: 60 },
        { key: "show", fixed: true, point: B, start: "19:00", minutes: 120 },
      ],
      { start: A, end: A },
      () => 10,
    );
    expect(r.order).toEqual(["a", "c", "b", "show"]);
    expect(r.changed).toBe(true);
    expect(r.afterMinutes).toBeLessThanOrEqual(r.beforeMinutes);
    expect(r.times.get("a")).toEqual({ start: "10:00", end: "11:00" });
    expect(r.times.get("c")).toEqual({ start: "11:10", end: "12:10" });
    expect(r.times.has("show")).toBe(false);
  });

  it("leaves an already short order alone", () => {
    const r = optimizeDay(
      [
        { key: "a", fixed: false, point: A, start: "10:00", minutes: 60 },
        { key: "c", fixed: false, point: C, start: "11:30", minutes: 60 },
        { key: "b", fixed: false, point: B, start: "13:00", minutes: 60 },
      ],
      { start: null, end: null },
    );
    expect(r.changed).toBe(false);
  });
});

describe("sequentialTimes", () => {
  it("chains stops with travel between them and keeps fixed ones where they are", () => {
    const a = { lat: 55.75, lng: 37.62 };
    const b = { lat: 55.76, lng: 37.62 };
    const times = sequentialTimes(
      [
        { key: "1", fixed: false, point: a, start: "10:00", minutes: 60 },
        { key: "2", fixed: true, point: b, start: "11:30", minutes: 60 },
        { key: "3", fixed: false, point: a, start: null, minutes: 30 },
      ],
      () => 15,
    );
    expect(times.get("1")).toEqual({ start: "10:00", end: "11:00" });
    expect(times.has("2")).toBe(false);
    expect(times.get("3")).toEqual({ start: "12:45", end: "13:15" });
  });
});

describe("modeMinutes", () => {
  it("fills in each way of getting there", () => {
    expect(modeMinutes("walk", 1.5)).toBe(18);
    expect(modeMinutes("walk", 1.5, { walk: 16 })).toBe(16);
    expect(modeMinutes("taxi", 5, { car: 12 })).toBe(17);
    expect(modeMinutes("taxi", 5)).toBe(17);
    expect(modeMinutes("metro", 6)).toBe(22);
    expect(modeMinutes("bus", 3)).toBe(20);
  });
});
