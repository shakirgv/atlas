import { describe, expect, it } from "vitest";
import { buildCalendar, foldLine, tripEvents, wallTimeToUtc, type IcsStop } from "@/lib/ics";
import { timelineTicks, tickUnit } from "@/lib/route-ticks";
import { filterStops, regionGroups, stopOnDate, type CountryStop } from "@/lib/route-view";
import { isPlanShare, parseShareConfig } from "@/lib/share";
import { buildPlanView, redactor } from "@/lib/share-plan";
import type { TimelineBooking } from "@/lib/timeline";
import { groupTrips, searchTrips, type TripListItem } from "@/lib/trip-list";
import { splitDates } from "@/lib/trip-plan";
import { dateProblems, nightCoverage, tripProgress, type ProgressInput } from "@/lib/trip-progress";
import { effectiveTripStatus, lengthText, tripCountdown } from "@/lib/trip-status";
import { offsetsOf, visibleRange } from "@/lib/virtual";

const today = "2026-12-09";

describe("trip status", () => {
  it("follows the dates, and dreaming wins", () => {
    expect(effectiveTripStatus({ status: "planning", start_date: "2027-01-01", end_date: "2027-01-14" }, today)).toBe("planning");
    expect(effectiveTripStatus({ status: "planning", start_date: "2026-12-01", end_date: "2026-12-14" }, today)).toBe("ongoing");
    expect(effectiveTripStatus({ status: "ongoing", start_date: "2026-01-01", end_date: "2026-01-14" }, today)).toBe("completed");
    expect(effectiveTripStatus({ status: "dreaming", start_date: "2020-01-01", end_date: "2020-01-02" }, today)).toBe("dreaming");
  });

  it("words the length and countdown", () => {
    expect(lengthText("2027-02-01", "2027-02-14")).toBe("14 days · 13 nights");
    expect(tripCountdown({ start_date: "2027-02-11", end_date: "2027-02-20" }, today)).toBe("64 days to go");
    expect(tripCountdown({ start_date: "2026-12-07", end_date: "2026-12-20" }, today)).toBe("Day 3 of 14");
    expect(tripCountdown({ start_date: "2026-09-01", end_date: "2026-10-01" }, today)).toBe("Ended 2 months ago");
  });
});

const country = (id: string, order: number, arrive: string | null, depart: string | null) => ({ id, name: id, flag: "", order_index: order, arrive_date: arrive, depart_date: depart, budget: null });

const empty = (patch: Partial<ProgressInput> = {}): ProgressInput => ({
  today,
  trip: { id: "t", status: "planning", start_date: "2027-02-01", end_date: "2027-02-10", total_budget: null },
  countries: [],
  cities: [],
  days: [],
  expenses: [],
  bookings: [],
  packing: [],
  documents: [],
  legs: [],
  ...patch,
});

const booking = (patch: Partial<TimelineBooking>): TimelineBooking => ({ id: "b", type: "hotel", title: "Stay", from_label: null, to_label: null, start_at: null, end_at: null, confirmation_no: null, status: "booked", city_id: null, ...patch });

describe("prep progress", () => {
  it("starts at nothing and never reaches 100 with a step open", () => {
    expect(tripProgress(empty()).percent).toBe(0);
    const nearly = tripProgress(empty({ countries: [country("RU", 0, "2027-02-01", "2027-02-10")] }));
    expect(nearly.percent).toBeLessThan(100);
    expect(nearly.open.length).toBeGreaterThan(0);
  });

  it("asks a dream only for planning, and packing only near departure", () => {
    const dream = tripProgress(empty({ trip: { ...empty().trip, status: "dreaming" } }));
    expect(dream.steps.map((s) => s.key)).toEqual(["countries", "cities", "dates", "days", "budget"]);
    expect(tripProgress(empty()).steps.find((s) => s.key === "packing")?.state).toBe("not_due");
  });

  it("reports gaps and overlaps between stops", () => {
    expect(dateProblems([country("A", 0, "2027-02-01", "2027-02-05"), country("B", 1, "2027-02-05", "2027-02-10")], "2027-02-01", "2027-02-10").issues).toEqual([]);
    expect(dateProblems([country("A", 0, "2027-02-01", "2027-02-04"), country("B", 1, "2027-02-08", "2027-02-10")], "2027-02-01", "2027-02-10").issues[0]!.text).toContain("3 days with no country");
    expect(dateProblems([country("A", 0, "2027-02-01", "2027-02-06"), country("B", 1, "2027-02-04", "2027-02-10")], "2027-02-01", "2027-02-10").issues[0]!.text).toContain("overlap");
  });

  it("counts the nights a booked stay covers", () => {
    expect(nightCoverage("2027-02-01", "2027-02-05", [booking({ start_at: "2027-02-01T14:00", end_at: "2027-02-03T11:00" }), booking({ status: "pending", start_at: "2027-02-03", end_at: "2027-02-05" })])).toEqual({ total: 4, covered: 2 });
  });
});

describe("new trip dates", () => {
  it("shares them evenly with no gaps", () => {
    expect(splitDates("2027-02-01", "2027-02-10", 3)).toEqual([
      { arrive: "2027-02-01", depart: "2027-02-04" },
      { arrive: "2027-02-04", depart: "2027-02-07" },
      { arrive: "2027-02-07", depart: "2027-02-10" },
    ]);
  });
});

const item = (id: string, patch: Partial<TripListItem>): TripListItem => ({ id, title: id, status: "planning", start_date: null, end_date: null, created_at: "2026-01-01", archived: false, coverUrl: null, countries: [], cityCount: 0, dayCount: 0, countdown: null, budget: null, prep: null, ...patch });

describe("trips list", () => {
  it("groups in order, hides empty sections and finds by country", () => {
    const trips = [item("late", { start_date: "2028-01-01" }), item("soon", { start_date: "2027-01-01", countries: [{ name: "Türkiye", flag: "" }] }), item("old", { status: "completed", end_date: "2024-01-01" }), item("recent", { status: "completed", end_date: "2025-01-01" }), item("hidden", { archived: true })];
    const sections = groupTrips(trips, "start");
    expect(sections.map((s) => s.key)).toEqual(["upcoming", "completed", "archived"]);
    expect(sections[0]!.trips.map((t) => t.id)).toEqual(["soon", "late"]);
    expect(sections[1]!.trips.map((t) => t.id)).toEqual(["recent", "old"]);
    expect(searchTrips(trips, "turkiye").map((t) => t.id)).toEqual(["soon"]);
  });
});

const stop = (id: string, region: string, arrive: string, depart: string): CountryStop => ({ id, code: "XX", name: id, flag: "", region, arrive, depart, days: 2, display: "planned", coverUrl: null, cities: [], places: 0, itineraryDays: 0, leg: null });

describe("big routes", () => {
  const stops = [stop("a", "Europe", "2037-01-01", "2037-01-02"), stop("b", "Europe", "2037-01-02", "2037-01-03"), stop("c", "Asia", "2037-02-01", "2037-02-03"), stop("d", "Europe", "2037-03-01", "2037-03-02")];

  it("groups by stretch, filters and jumps to a date", () => {
    expect(regionGroups(stops).map((g) => [g.region, g.stops.length])).toEqual([["Europe", 2], ["Asia", 1], ["Europe", 1]]);
    expect(filterStops(stops, { query: "", region: "Asia" }).map((s) => s.id)).toEqual(["c"]);
    expect(stopOnDate(stops, "2037-01-20")?.id).toBe("c");
  });

  it("picks tick density from the length and keeps labels apart", () => {
    expect([tickUnit(31), tickUnit(120), tickUnit(730), tickUnit(731)]).toEqual(["day", "week", "month", "year"]);
    const ticks = timelineTicks({ start: "2037-01-01", total: 2350, width: 360, zoom: 1 }).filter((t) => t.label);
    for (let i = 1; i < ticks.length; i++) expect(((ticks[i]!.day - ticks[i - 1]!.day) / 2350) * 360).toBeGreaterThanOrEqual(44);
  });

  it("renders only the rows on screen", () => {
    const { from, to } = visibleRange(offsetsOf(Array(641).fill(50)), 5000, 600);
    expect(from).toBe(96);
    expect(to - from).toBeLessThan(25);
  });
});

describe("public plan link", () => {
  const view = buildPlanView({
    trip: { title: "Winter", description: "Code AB12 CD", start_date: "2027-02-01", end_date: "2027-02-03" },
    countries: [{ id: "c", country_code: "RU", order_index: 0, arrive_date: "2027-02-01", depart_date: "2027-02-03", budget: 999, notes: "SECRET-NOTE" } as never],
    cities: [{ id: "m", trip_country_id: "c", name: "Moscow", order_index: 0, lat: 55.755826, lng: 37.6173, arrive_date: null, depart_date: null, notes: "SECRET-NOTE" } as never],
    days: [{ id: "d", trip_country_id: "c", city_id: "m", day_number: 1, date: "2027-02-01", title: null, notes: "SECRET-NOTE" } as never],
    items: [{ day_id: "d", title: "Check in ab12-cd", start_time: "14:00:00", order_index: 0, notes: "SECRET-NOTE", cost: 999 } as never],
    secrets: ["AB12CD", null],
  });

  it("carries no private field and no confirmation code", () => {
    const json = JSON.stringify(view);
    expect(json).not.toMatch(/SECRET|999|budget|notes|cost|confirmation/i);
    expect(json.replace(/[\s-]/g, "").toUpperCase()).not.toContain("AB12CD");
    expect(view.points).toEqual([{ lat: 55.8, lng: 37.6 }]);
    expect(view.countries[0]!.itinerary[0]!.stops[0]).toEqual({ time: "14:00", title: "Check in •••" });
  });

  it("leaves short words alone and is told apart from story links", () => {
    expect(redactor(["ab"])("a cab")).toBe("a cab");
    expect(isPlanShare({ plan: true })).toBe(true);
    expect(isPlanShare(parseShareConfig({}))).toBe(false);
  });
});

describe("calendar file", () => {
  const stops: IcsStop[] = [{ key: "city:m", name: "Moscow", country: "Russia", tz: "Europe/Moscow", arrive: "2027-02-01", depart: "2027-02-05", cityId: "m" }];
  const events = tripEvents({
    tripTitle: "Winter",
    stops,
    bookings: [booking({ id: "f", type: "flight", title: "J2 835", from_label: "Baku", to_label: "Moscow", start_at: "2027-02-01T10:00:00", end_at: "2027-02-01T12:30:00", confirmation_no: "XYZ123" }), booking({ id: "x", status: "cancelled", start_at: "2027-02-02" })],
    days: [{ id: "d", date: "2027-02-05", city_id: "m" }],
    items: [{ id: "i", day_id: "d", title: "Flight Moscow → Baku", type: "transport", start_time: "18:00:00", done: false, order_index: 0 }],
    home: { name: "Baku", tz: "Asia/Baku" },
  });

  it("puts each end of a journey in its own time zone", () => {
    const flight = events.find((e) => e.uid === "booking-f")!;
    expect(flight.start).toEqual(new Date("2027-02-01T06:00:00Z"));
    expect(flight.end).toEqual(new Date("2027-02-01T09:30:00Z"));
    expect(events.find((e) => e.uid === "flight-i")!.start).toEqual(new Date("2027-02-05T15:00:00Z"));
    expect(wallTimeToUtc("2027-07-01T12:00", "Europe/London")).toEqual(new Date("2027-07-01T11:00:00Z"));
  });

  it("makes one all-day event per stop and skips cancelled bookings", () => {
    expect(events.filter((e) => e.allDay)).toMatchObject([{ title: "Moscow, Russia", start: "2027-02-01", end: "2027-02-06" }]);
    expect(events.some((e) => e.uid.includes("booking-x"))).toBe(false);
    const file = buildCalendar("Winter", events, new Date("2026-12-09T00:00:00Z"));
    expect(file).toContain("DTSTART;VALUE=DATE:20270201\r\n");
    expect(file).toContain("DTSTART:20270201T060000Z\r\n");
    expect(file).toContain("LOCATION:Moscow\\, Russia");
  });

  it("folds long lines without splitting a character", () => {
    const folded = foldLine(`SUMMARY:${"Ş".repeat(100)}`).split("\r\n");
    expect(folded.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(`SUMMARY:${"Ş".repeat(100)}`);
  });
});
