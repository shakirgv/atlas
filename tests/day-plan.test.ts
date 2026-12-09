import { describe, expect, it } from "vitest";
import { geoKey, geoQueries, legendKinds, locateEntry, planDay, routeInTitle, stopMinutes, type PlanBooking, type PlanPlace, type PlanStop } from "@/lib/day-plan";
import { derivedKind, isCustomKind, itemKind, typeForKind } from "@/lib/item-icons";

const DAY = { id: "d1", date: "2027-01-10", city_id: "msk" };

let n = 0;
const stop = (title: string, start: string | null, extra: Partial<PlanStop> = {}): PlanStop => ({
  id: `s${++n}`,
  day_id: "d1",
  title,
  type: "activity",
  start_time: start,
  end_time: null,
  done: false,
  order_index: n,
  place_id: null,
  notes: null,
  ...extra,
});

const booking = (id: string, type: string, title: string, start_at: string, end_at: string | null, extra: Partial<PlanBooking> = {}): PlanBooking => ({
  id,
  type,
  title,
  from_label: null,
  to_label: null,
  start_at,
  end_at,
  confirmation_no: null,
  status: "booked",
  city_id: null,
  ...extra,
});

const FLIGHT = booking("b-flight", "flight", "AZAL Baku → Moscow", "2027-01-10T08:05:00", "2027-01-10T11:30:00", { from_label: "Baku", to_label: "Moscow (VKO)", confirmation_no: "AZ123" });
const HOTEL = booking("b-hotel", "hotel", "Moscow hotel (4 nights)", "2027-01-10T14:00:00", "2027-01-14T12:00:00", { to_label: "Tverskaya 3, Moscow", city_id: "msk" });

describe("one row for a stop and its booking", () => {
  it("shows Day 1 of Russia Winter 2027 without duplicates", () => {
    const stops = [stop("Flight Baku → Moscow (VKO)", "08:05", { type: "transport" }), stop("Hotel check-in", "12:30", { type: "stay" }), stop("Red Square", "16:00")];
    const rows = planDay({ day: DAY, stops, bookings: [FLIGHT, HOTEL], places: [], cityName: (id) => (id === "msk" ? "Moscow" : null) });
    expect(rows.map((r) => r.title)).toEqual(["AZAL Baku → Moscow", "Moscow hotel (4 nights)", "Red Square"]);
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({ kind: "flight", badge: "confirmed", start: "08:05", end: "11:30", timeMismatch: false });
    expect(rows[1]).toMatchObject({ kind: "checkin", badge: "booked", start: "12:30", bookingTime: "14:00", timeMismatch: true });
  });

  it("stops warning about the time once the stop says to keep its own", () => {
    const rows = planDay({ day: DAY, stops: [stop("Hotel check-in", "12:30", { type: "stay", keep_time: true })], bookings: [HOTEL], places: [] });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.timeMismatch).toBe(false);
  });

  it("keeps a linked stop on its booking whatever its title says", () => {
    const rows = planDay({ day: DAY, stops: [stop("Off to Russia!", "07:00", { booking_id: "b-flight" })], bookings: [FLIGHT], places: [] });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.booking?.id).toBe("b-flight");
  });

  it("keeps events more than three hours apart separate", () => {
    const rows = planDay({ day: DAY, stops: [stop("Hotel check-in", "18:30", { type: "stay" })], bookings: [HOTEL], places: [] });
    expect(rows).toHaveLength(2);
  });

  it("puts a booking with no stop in by its time, and numbers it", () => {
    const stops = [stop("Breakfast", "09:00"), stop("Lunch", "13:00")];
    const rows = planDay({ day: DAY, stops, bookings: [booking("b-tour", "tour", "Kremlin tour", "2027-01-10T11:00:00", null)], places: [] });
    expect(rows.map((r) => [r.number, r.title, r.locked])).toEqual([
      [1, "Breakfast", false],
      [2, "Kremlin tour", true],
      [3, "Lunch", false],
    ]);
  });

  it("shows a stay's check-out on the day it ends", () => {
    const rows = planDay({ day: { ...DAY, date: "2027-01-14" }, stops: [], bookings: [HOTEL], places: [] });
    expect(rows[0]).toMatchObject({ kind: "checkout", start: "12:00", title: "Check-out · Moscow hotel (4 nights)" });
  });
});

describe("a stop's type comes from its place", () => {
  const GUM: PlanPlace = { id: "gum", name: "GUM", category: "shopping", city_id: "msk", lat: 55.754, lng: 37.621 };
  const BOLSHOI: PlanPlace = { id: "bolshoi", name: "Bolshoi Theatre", category: "nightlife", city_id: "msk", lat: 55.76, lng: 37.618 };

  it("uses the place category before the generic stored type", () => {
    expect(itemKind({ type: "activity", title: "GUM" }, "shopping")).toBe("shopping");
    expect(itemKind({ type: "transport", title: "Moscow Metro: Ploshchad Revolyutsii" }, "sight")).toBe("sight");
    expect(itemKind({ type: "activity", title: "Bolshoi Theatre" }, "nightlife")).toBe("nightlife");
  });

  it("lets a hand-picked type win and marks it custom", () => {
    const s = { type: "activity", title: "GUM", kind: "food" };
    expect(itemKind(s, "shopping")).toBe("food");
    expect(isCustomKind(s, "shopping")).toBe(true);
    expect(isCustomKind({ ...s, kind: "shopping" }, "shopping")).toBe(false);
    const rows = planDay({ day: DAY, stops: [stop("GUM", "10:00", { place_id: "gum", kind: "food" })], bookings: [], places: [GUM, BOLSHOI] });
    expect(rows[0]).toMatchObject({ kind: "food", custom: true });
  });

  it("stores the coarse type that goes with a kind", () => {
    expect(typeForKind("shopping")).toBe("activity");
    expect(typeForKind("cafe")).toBe("food");
    expect(typeForKind("flight")).toBe("transport");
    expect(typeForKind("checkout")).toBe("stay");
    expect(derivedKind({ type: "stay", title: "Check-out" }, "stay")).toBe("checkout");
  });

  it("lists the kinds of a day once each for the legend", () => {
    const rows = planDay({ day: DAY, stops: [stop("GUM", "10:00", { place_id: "gum" }), stop("Bolshoi", "19:00", { place_id: "bolshoi" }), stop("GUM again", "21:00", { place_id: "gum" })], bookings: [], places: [GUM, BOLSHOI] });
    expect(legendKinds(rows).map((l) => l.kind)).toEqual(["shopping", "nightlife"]);
  });
});

describe("where a row is on the day map", () => {
  const MOSCOW = { id: "msk", name: "Moscow", lat: 55.75, lng: 37.62 };
  const places = new Map<string, PlanPlace>();

  it("pins a flight where it lands when it leaves from another country", () => {
    const rows = planDay({ day: DAY, stops: [], bookings: [FLIGHT], places: [] });
    const ctx = { date: DAY.date, cities: [MOSCOW], places, stayPlace: null };
    const qs = geoQueries(rows, ctx);
    expect(qs.map((q) => q.q)).toEqual(["Baku airport", "Moscow (VKO) airport"]);
    const geocoded = new Map([
      [qs[0]!.key, { lat: 40.47, lng: 50.05 }],
      [qs[1]!.key, { lat: 55.6, lng: 37.27 }],
    ]);
    const loc = locateEntry(rows[0]!, { ...ctx, geocoded });
    expect(loc.pin).toEqual({ lat: 55.6, lng: 37.27 });
    expect(loc.to).toEqual({ lat: 55.6, lng: 37.27 });
  });

  it("finds the hotel from its address and leaves a stop with nothing to go on unpinned", () => {
    const rows = planDay({ day: DAY, stops: [stop("Hotel check-in", "14:00", { type: "stay" }), stop("Meet Anna", "18:00")], bookings: [HOTEL], places: [] });
    const geocoded = new Map([[geoKey("Tverskaya 3, Moscow", { lat: 55.75, lng: 37.62 }), { lat: 55.757, lng: 37.613 }]]);
    const ctx = { date: DAY.date, cities: [MOSCOW], places, stayPlace: null, geocoded };
    expect(locateEntry(rows[0]!, ctx).pin).toEqual({ lat: 55.757, lng: 37.613 });
    expect(locateEntry(rows[1]!, ctx).pin).toBeNull();
  });

  it("reads a route from a stop's title", () => {
    expect(routeInTitle("Flight Baku → Moscow (VKO)")).toEqual({ from: "Baku", to: "Moscow (VKO)" });
    expect(routeInTitle("Sapsan Moscow -> Saint Petersburg")).toEqual({ from: "Sapsan Moscow", to: "Saint Petersburg" });
    expect(routeInTitle("Red Square")).toBeNull();
  });
});

describe("how long a stop lasts", () => {
  it("takes the end time, then its own length, then the place's usual visit", () => {
    expect(stopMinutes({ start_time: "10:00", end_time: "12:00" })).toBe(120);
    expect(stopMinutes({ start_time: "10:00", end_time: null, duration_minutes: 45 })).toBe(45);
    expect(stopMinutes({ start_time: "10:00", end_time: null }, { visit_minutes: 90 })).toBe(90);
    expect(stopMinutes({ start_time: null, end_time: null })).toBeNull();
  });
});
