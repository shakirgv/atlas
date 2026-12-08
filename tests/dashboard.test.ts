import { describe, expect, it } from "vitest";
import { countdownItems, countdownProgress } from "@/lib/countdown-tasks";
import { categoryGroups, dailyBudget } from "@/lib/dashboard-budget";
import { goodToKnow, sunTimes } from "@/lib/good-to-know";
import { bookedShare, bySeverity, packedShare, prepPercent, tripChecks, tripDates, unbooked, type TripCheckInput } from "@/lib/trip-checks";

describe("budget card", () => {
  it("folds the categories into five groups", () => {
    const groups = categoryGroups([
      { category: "flights", actual: 10, planned: 100 },
      { category: "transport", actual: 5, planned: 20 },
      { category: "visa", actual: 0, planned: 30 },
    ]);
    expect(groups.map((g) => g.key)).toEqual(["transport", "accommodation", "food", "activities", "other"]);
    expect(groups[0]).toMatchObject({ planned: 120, actual: 15 });
    expect(groups[4]).toMatchObject({ planned: 30, actual: 0 });
  });

  it("takes flights and accommodation off once before splitting by day", () => {
    const expenses = [
      { category: "flights" as const, kind: "planned" as const, amount_base: 400 },
      { category: "flights" as const, kind: "actual" as const, amount_base: 420 },
      { category: "accommodation" as const, kind: "planned" as const, amount_base: 300 },
      { category: "food" as const, kind: "actual" as const, amount_base: 50 },
    ];
    expect(dailyBudget(1720, expenses, 10)).toMatchObject({ perDay: 100, fixed: 720, short: false });
    expect(dailyBudget(500, expenses, 10)).toMatchObject({ perDay: 0, short: true });
    expect(dailyBudget(0, expenses, 10)).toBeNull();
    expect(dailyBudget(500, expenses, 0)).toBeNull();
  });
});

describe("countdown tasks", () => {
  it("shows what is due plus the next one", () => {
    const items = countdownItems("2027-03-18", "2027-03-05", ["insurance"]);
    expect(items.filter((t) => !t.done).map((t) => t.id)).toEqual(["passport-visa", "bank", "confirm-bookings", "offline-maps", "cash"]);
    expect(items.find((t) => t.id === "cash")).toMatchObject({ state: "upcoming", inDays: 6 });
    expect(items.find((t) => t.id === "bank")?.state).toBe("overdue");
  });

  it("only shows the next task when nothing is due, and nothing once the trip started", () => {
    expect(countdownItems("2027-03-18", "2026-12-08", []).map((t) => t.id)).toEqual(["insurance"]);
    expect(countdownItems("2027-03-18", "2027-03-19", [])).toEqual([]);
    expect(countdownItems(null, "2027-03-19", [])).toEqual([]);
  });

  it("counts progress over every task, ignoring unknown ids", () => {
    expect(countdownProgress(["insurance", "gone"])).toBeCloseTo(0.1);
  });
});

const trip = { id: "t", status: "planned", start_date: null, end_date: null } as unknown as TripCheckInput["trip"];
const days = [{ id: "d1", date: "2027-03-18", city_id: null }];
const stop = (id: string, title: string, type: string) => ({ id, day_id: "d1", title, type, start_time: null, done: false, order_index: 0 }) as unknown as TripCheckInput["stops"][number];
const booking = (more: object) => ({ id: "b", type: "hotel", title: "Hotel", status: "booked", start_at: "2027-03-18T14:00:00", end_at: "2027-03-20T12:00:00", from_label: null, to_label: null, city_id: null, confirmation_no: null, ...more }) as unknown as TripCheckInput["bookings"][number];

const input = (more: Partial<TripCheckInput> = {}): TripCheckInput => ({ today: "2026-12-08", trip, departure: "2027-03-18", end: "2027-03-29", documents: [], bookings: [], days, stops: [], packing: [], budget: { total: 0, planned: 0 }, currency: "AZN", ...more });
const ids = (more?: Partial<TripCheckInput>) => tripChecks(input(more)).map((a) => a.id);

describe("trip checks", () => {
  it("reads trip dates from its countries when the trip has none", () => {
    const countries = [
      { trip_id: "t", arrive_date: "2027-03-23", depart_date: "2027-03-29" },
      { trip_id: "t", arrive_date: "2027-03-18", depart_date: "2027-03-23" },
      { trip_id: "x", arrive_date: "2020-01-01", depart_date: "2020-01-02" },
    ];
    expect(tripDates(trip, countries)).toEqual({ departure: "2027-03-18", end: "2027-03-29" });
  });

  it("flags flights and hotels that nothing confirms", () => {
    const stops = [stop("1", "Flight Baku → Astana", "transport"), stop("2", "Astana hotel", "hotel"), stop("3", "Museum", "activity")];
    expect(unbooked(stops, [], days, "2026-12-08")).toEqual(["Flight Baku → Astana", "Astana hotel"]);
    expect(unbooked(stops, [booking({})], days, "2026-12-08")).toEqual(["Flight Baku → Astana"]);
    expect(unbooked([], [booking({ status: "pending", title: "Pending stay" })], days, "2026-12-08")).toEqual(["Pending stay"]);
  });

  it("warns about missing passport, packing and insurance, and stays quiet after the trip", () => {
    expect(ids()).toEqual(["passport-missing", "packing", "insurance"]);
    expect(ids({ trip: { ...trip, status: "completed" } })).toEqual([]);
    expect(ids({ end: "2026-01-01" })).toEqual([]);
  });

  it("asks for half the packing within a week of leaving", () => {
    const packing = [{ packed: true }, { packed: false }, { packed: false }];
    expect(ids({ packing })).not.toContain("packing");
    expect(tripChecks(input({ packing, today: "2027-03-12" })).find((a) => a.id === "packing")?.level).toBe("warning");
  });

  it("shows the buffer at 95% of budget and above", () => {
    expect(ids({ budget: { total: 1000, planned: 949 } })).not.toContain("buffer");
    expect(tripChecks(input({ budget: { total: 1000, planned: 950 } })).find((a) => a.id === "buffer")).toMatchObject({ level: "warning" });
    expect(tripChecks(input({ budget: { total: 1000, planned: 1100 } })).find((a) => a.id === "buffer")?.level).toBe("danger");
  });

  it("sorts by severity", () => {
    const alerts = tripChecks(input({ budget: { total: 100, planned: 200 } }));
    expect(bySeverity(alerts).map((a) => a.level)).toEqual(["danger", "warning", "warning", "info"]);
  });

  it("averages bookings, packing and tasks", () => {
    expect(bookedShare([{ status: "booked" }, { status: "pending" }, { status: "cancelled" }])).toBe(0.5);
    expect(packedShare([])).toBe(0);
    expect(prepPercent(1, 0.5, 0)).toBe(50);
  });
});

describe("good to know", () => {
  it("gives the rate, facts and sun times for Kazakhstan", () => {
    const info = goodToKnow({ code: "KZ", date: "2027-03-18", lat: 51.17, lng: 71.45, tz: "Asia/Almaty", override: null, rates: { AZN: 1, KZT: 308.4 } });
    expect(info.money).toEqual({ home: "AZN", code: "KZT", rate: 308.4 });
    expect(info.phrases.length).toBeGreaterThanOrEqual(3);
    expect(info.emergency.length).toBeGreaterThan(0);
    expect(info.sun?.sunrise).toMatch(/^\d{2}:\d{2}$/);
  });

  it("keeps the currency without a rate, and skips sun times without a time zone", () => {
    const info = goodToKnow({ code: "RU", date: "2027-03-23", lat: 55.75, lng: 37.62, tz: null, override: null, rates: null });
    expect(info.money).toMatchObject({ code: "RUB", rate: null });
    expect(info.sun).toBeNull();
    expect(sunTimes("2027-03-23", 55.75, 37.62, "Europe/Moscow")!.sunrise < "08:00").toBe(true);
  });
});
