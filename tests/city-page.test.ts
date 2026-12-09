import { describe, expect, it } from "vitest";
import { cityBudget, cityStays, defaultSlot, forecastForStay, forecastOn, hourDiffText, localTimeLine, nextStop, placeDays, stayDayRows } from "@/lib/city-page";
import { travelDays } from "@/lib/stay";
import type { Booking, ItineraryDay, ItineraryItem } from "@/lib/types";
import { noteSuggestions, mergeCityInfo, readCityInfo, cityInfoLines } from "@/lib/city-info";

const day = (id: string, n: number, date: string | null, city_id: string | null): ItineraryDay => ({ id, day_number: n, date, city_id, trip_country_id: "ru", title: null, notes: null, created_at: "", user_id: "u" });
const item = (id: string, day_id: string, over: Partial<ItineraryItem> = {}): ItineraryItem => ({ id, day_id, title: id, type: "activity", start_time: null, end_time: null, place_id: null, done: false, order_index: 0, notes: null, created_at: "", user_id: "u", ...over });

const msk = { id: "msk", arrive_date: "2027-02-10", depart_date: "2027-02-14", trip_country_id: "ru" };
const stops = [
  { id: "msk", name: "Moscow", arrive: "2027-02-10", depart: "2027-02-14" },
  { id: "spb", name: "Saint Petersburg", arrive: "2027-02-14", depart: "2027-02-17" },
];
const days = [day("d1", 1, "2027-02-10", "msk"), day("d2", 2, "2027-02-11", "msk"), day("d3", 3, "2027-02-12", "msk"), day("d4", 4, "2027-02-13", "msk"), day("d5", 5, "2027-02-14", "spb"), day("d6", 6, "2027-02-15", "spb")];

describe("Days here", () => {
  it("lists every day of the stay, travel day included", () => {
    const rows = stayDayRows(msk, days, [item("a", "d5")], travelDays(stops));
    expect(rows.map((r) => r.date)).toEqual(["2027-02-10", "2027-02-11", "2027-02-12", "2027-02-13", "2027-02-14"]);
    expect(rows[4]!.day?.id).toBe("d5");
    expect(rows[4]!.stops).toBe(1);
    expect(rows[4]!.travel).toEqual({ other: "Saint Petersburg", direction: "leaving" });
    expect(rows[0]!.travel).toBeNull();
  });
  it("lists a date with no itinerary day as an empty row", () => {
    const rows = stayDayRows(msk, days.slice(0, 2), [], travelDays(stops));
    expect(rows).toHaveLength(5);
    expect(rows[3]!.day).toBeNull();
  });
  it("falls back to the city's own days without dates", () => {
    const rows = stayDayRows({ id: "msk", arrive_date: null, depart_date: null }, days, [], new Map());
    expect(rows.map((r) => r.day?.id)).toEqual(["d1", "d2", "d3", "d4"]);
  });
  it("finds the next open stop only while the trip is upcoming or ongoing", () => {
    const rows = stayDayRows(msk, days, [], new Map());
    const items = [item("late", "d2", { start_time: "15:00:00" }), item("early", "d2", { start_time: "10:30:00", title: "VDNKh" }), item("done", "d1", { start_time: "09:00", done: true })];
    expect(nextStop(rows, items, "planning", "2027-01-01")).toMatchObject({ dayNumber: 2, time: "10:30", title: "VDNKh" });
    expect(nextStop(rows, items, "ongoing", "2027-02-12")).toBeNull();
    expect(nextStop(rows, items, "completed", "2027-01-01")).toBeNull();
  });
});

describe("places on days", () => {
  it("maps places to their day numbers", () => {
    const m = placeDays([{ day_id: "d2", place_id: "p1" }, { day_id: "d1", place_id: "p1" }, { day_id: "d1", place_id: null }], days);
    expect(m.get("p1")).toEqual([1, 2]);
  });
  it("puts a new stop after the last one, rounded up to 30 minutes", () => {
    expect(defaultSlot([])).toBe("10:00");
    expect(defaultSlot([{ start_time: "10:00", end_time: "11:10" }])).toBe("11:30");
    expect(defaultSlot([{ start_time: "09:00", end_time: null }])).toBe("10:00");
    expect(defaultSlot([{ start_time: "23:00", end_time: null }])).toBe("22:30");
  });
});

describe("stays", () => {
  const b = (id: string, over: Partial<Booking>): Booking => ({ id, type: "hotel", title: id, status: "booked", city_id: null, trip_country_id: "ru", start_at: "2027-02-10T14:00", end_at: "2027-02-14T11:00", ...over }) as Booking;
  it("keeps this city's hotels in order, and ignores others and cancelled ones", () => {
    const list = cityStays([b("b", { start_at: "2027-02-12T14:00" }), b("a", { city_id: "msk" }), b("x", { city_id: "spb" }), b("c", { status: "cancelled", city_id: "msk" }), b("f", { type: "flight" })], msk);
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("budget", () => {
  const e = (id: string, kind: string, category: string, amount_base: number, city_id = "msk") => ({ id, title: id, kind, category, amount_base, city_id });
  it("splits estimated and spent and ranks the top items", () => {
    const r = cityBudget([e("a", "planned", "food", 100), e("b", "planned", "accommodation", 400), e("c", "actual", "food", 50), e("d", "planned", "food", 10, "spb"), e("g", "planned", "other", 5), e("h", "planned", "other", 1)], "msk", 600);
    expect(r.estimated).toBe(506);
    expect(r.spent).toBe(50);
    expect(r.cap).toBe(600);
    expect(r.byCategory[0]).toEqual({ category: "accommodation", total: 400 });
    expect(r.top.map((t) => t.id)).toEqual(["b", "a", "c"]);
    expect(cityBudget([], "msk", null).hasAny).toBe(false);
  });
});

describe("forecast", () => {
  it("switches on within 14 days of arrival or while the stay is under way", () => {
    expect(forecastOn("2027-02-10", "2027-02-14", "2027-01-27")).toBe(true);
    expect(forecastOn("2027-02-10", "2027-02-14", "2027-01-26")).toBe(false);
    expect(forecastOn("2027-02-10", "2027-02-14", "2027-02-12")).toBe(true);
    expect(forecastOn("2027-02-10", "2027-02-14", "2027-02-15")).toBe(false);
    expect(forecastOn(null, null, "2027-02-12")).toBe(false);
  });
  it("keeps only the days inside the stay", () => {
    const f = [{ date: "2027-02-09" }, { date: "2027-02-10" }, { date: "2027-02-14" }, { date: "2027-02-15" }];
    expect(forecastForStay(f, "2027-02-10", "2027-02-14").map((d) => d.date)).toEqual(["2027-02-10", "2027-02-14"]);
  });
});

describe("local time", () => {
  it("shows the time and the difference from home", () => {
    const now = new Date("2027-02-10T10:32:00Z");
    expect(localTimeLine("Europe/Moscow", "Asia/Baku", "Baku", now)).toBe("13:32 local · −1 h");
    expect(localTimeLine("Asia/Baku", "Asia/Baku", "Baku", now)).toBe("14:32 local · same as Baku");
    expect(localTimeLine(null, "Asia/Baku", "Baku", now)).toBeNull();
    expect(hourDiffText(5.5)).toBe("+5 h 30 m");
  });
});

describe("local info", () => {
  it("starts empty and merges patches", () => {
    expect(readCityInfo(undefined)).toEqual({});
    const a = mergeCityInfo({}, { transit: "Moscow Metro", neighbourhoods: [{ name: "Arbat", note: "Pedestrian street" }] });
    expect(a).toEqual({ transit: "Moscow Metro", neighbourhoods: [{ name: "Arbat", note: "Pedestrian street" }] });
    expect(mergeCityInfo(a, { transit: null, neighbourhoods: [] })).toEqual({});
    expect(cityInfoLines(a).map((l) => l.label)).toEqual(["Public transport", "Neighbourhoods"]);
  });
  it("suggests lines of my notes for a topic without inventing any", () => {
    const notes = "# Moscow\n- Take the Metro, it is fast and cheap\n- Buy a Troika card at the airport\n- Beware of pickpockets on the Arbat\nNice weather.";
    expect(noteSuggestions(notes, "transit")).toEqual(["Take the Metro, it is fast and cheap"]);
    expect(noteSuggestions(notes, "payment")).toEqual(["Buy a Troika card at the airport"]);
    expect(noteSuggestions(notes, "safety")).toEqual(["Beware of pickpockets on the Arbat"]);
    expect(noteSuggestions(null, "taxi")).toEqual([]);
  });
});

import { cityLegs } from "@/lib/city-legs";
import { buildStops } from "@/lib/route";
import { buildTripLegs } from "@/lib/trip-legs";

describe("getting in and out", () => {
  const countries = [{ id: "ru", code: "RU", name: "Russia", order_index: 0, arrive_date: "2027-02-10", depart_date: "2027-02-20", transport_mode: "flight", transport_from: "GYD", transport_to: "VKO", transport_carrier: "AZAL", transport_number: "J2 8015", transport_booked: true }];
  const cities = [
    { id: "msk", trip_country_id: "ru", name: "Moscow", order_index: 0, lat: 55.75, lng: 37.62, arrive_date: "2027-02-10", depart_date: "2027-02-14", timezone: null, transport_mode: null },
    { id: "spb", trip_country_id: "ru", name: "Saint Petersburg", order_index: 1, lat: 59.93, lng: 30.33, arrive_date: "2027-02-14", depart_date: "2027-02-17", timezone: null, transport_mode: "train", transport_carrier: "Sapsan", transport_number: "752A" },
  ];
  const stops = buildStops(countries, cities);
  const legs = buildTripLegs({ stops: stops.map((s) => ({ key: s.key, name: s.name, lat: s.lat, lng: s.lng, tripCountryId: s.tripCountryId, countryCode: s.countryCode, arrive: s.arrive, depart: s.depart, transport: s.transport })), home: { name: "Baku", lat: 40.4, lng: 49.9 } });
  const base = { tripId: "t", tripCountryId: "ru", stops, legs, cities, countries, bookings: [] };

  it("takes the first city's way in from its country stop", () => {
    const { arrival, departure } = cityLegs({ ...base, cityId: "msk" });
    expect(arrival).toMatchObject({ mode: "flight", from: "GYD", to: "VKO", carrier: "AZAL", number: "J2 8015", booking: "booked", owner: { kind: "country", id: "ru" } });
    expect(departure).toMatchObject({ mode: "train", carrier: "Sapsan", to: "Saint Petersburg", booking: null, owner: { kind: "city", id: "spb" } });
    expect(departure!.draft).toMatchObject({ type: "train", city_id: "msk" });
  });
  it("sends the last city home", () => {
    const { arrival, departure } = cityLegs({ ...base, cityId: "spb" });
    expect(arrival).toMatchObject({ mode: "train", from: "Moscow", to: "Saint Petersburg" });
    expect(departure).toMatchObject({ toHome: true, to: "Baku", booking: null, owner: null });
  });
});
