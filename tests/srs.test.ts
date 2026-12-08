import { describe, expect, it } from "vitest";
import { AGAIN_DELAY_DAYS, MIN_EASE, buildQueue, formatInterval, newState, previewInterval, review, shouldApply, type SrsState } from "@/lib/srs";

const now = new Date("2026-12-08T10:00:00Z");
const hours = (s: SrsState) => (Date.parse(s.dueAt) - now.getTime()) / 3_600_000;

describe("srs review", () => {
  it("Again brings a new card back in 10 minutes", () => {
    const s = review(newState(now), 1, now);
    expect(s.intervalDays).toBeCloseTo(AGAIN_DELAY_DAYS, 3);
    expect(hours(s)).toBeCloseTo(10 / 60, 1);
    expect(s.reps).toBe(0);
  });

  it("Easy schedules later than Good, Good later than Hard, Hard later than Again", () => {
    const base = newState(now);
    const [a, h, g, e] = ([1, 2, 3, 4] as const).map((r) => hours(review(base, r, now)));
    expect(a).toBeLessThan(h!);
    expect(h).toBeLessThan(g!);
    expect(g).toBeLessThan(e!);
    expect(g).toBe(24);
    expect(e).toBe(96);
  });

  it("grows intervals with ease on repeated Good", () => {
    let s = newState(now);
    const intervals: number[] = [];
    for (let i = 0; i < 4; i++) {
      s = review(s, 3, new Date(s.dueAt));
      intervals.push(s.intervalDays);
    }
    expect(intervals[0]).toBe(1);
    expect(intervals[1]).toBe(3);
    expect(intervals[2]).toBeCloseTo(7.5, 1);
    expect(intervals[3]!).toBeGreaterThan(intervals[2]!);
  });

  it("a lapse resets reps, counts the lapse and lowers ease, never below the minimum", () => {
    let s = review(review(newState(now), 3, now), 3, now);
    s = review(s, 1, now);
    expect(s.reps).toBe(0);
    expect(s.lapses).toBe(1);
    for (let i = 0; i < 20; i++) s = review(s, 1, now);
    expect(s.ease).toBe(MIN_EASE);
  });

  it("Easy raises ease", () => {
    const s = review(newState(now), 4, now);
    expect(s.ease).toBeGreaterThan(2.5);
  });

  it("formats intervals", () => {
    expect(formatInterval(AGAIN_DELAY_DAYS)).toBe("10m");
    expect(formatInterval(0.5)).toBe("12h");
    expect(formatInterval(4)).toBe("4d");
    expect(previewInterval(newState(now), 3, now)).toBe("1d");
  });
});

describe("srs queue and sync", () => {
  const card = (id: string, dueAt: string, lastReviewAt: string | null, reps = 0) => ({ id, dueAt, lastReviewAt, reps });

  it("puts due cards first (oldest first), then new cards up to the daily limit", () => {
    const cards = [
      card("new1", now.toISOString(), null),
      card("due2", "2026-12-08T09:00:00Z", "2026-12-07T09:00:00Z", 1),
      card("future", "2026-12-10T09:00:00Z", "2026-12-07T09:00:00Z", 1),
      card("due1", "2026-12-07T09:00:00Z", "2026-12-06T09:00:00Z", 1),
      card("new2", now.toISOString(), null),
      card("new3", now.toISOString(), null),
    ];
    expect(buildQueue(cards, now, { newPerDay: 2, newStartedToday: 0 }).map((c) => c.id)).toEqual(["due1", "due2", "new1", "new2"]);
    expect(buildQueue(cards, now, { newPerDay: 2, newStartedToday: 2 }).map((c) => c.id)).toEqual(["due1", "due2"]);
  });

  it("last write wins by review time", () => {
    expect(shouldApply({ lastReviewAt: null }, "2026-12-08T10:00:00Z")).toBe(true);
    expect(shouldApply({ lastReviewAt: "2026-12-08T11:00:00Z" }, "2026-12-08T10:00:00Z")).toBe(false);
    expect(shouldApply({ lastReviewAt: "2026-12-08T09:00:00Z" }, "2026-12-08T10:00:00Z")).toBe(true);
  });
});
