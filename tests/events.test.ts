import { describe, expect, it } from "vitest";
import { dueNow, eventConflicts, groupByDate, isSameEvent, reminderMoments, type EventView } from "@/lib/events/model";
import { aiEventsSchema, holidayEvents, mapTicketmaster, nationwide, verifiedAiEvents, yearsBetween, type NagerHoliday } from "@/lib/events/sources";
import { holidayAlerts, inspirationAlerts } from "@/lib/events/heads-up";


const ev = (p: Partial<EventView>): EventView => ({
  id: "e1",
  title: "Jazz night",
  category: "concert",
  startDate: "2027-02-23",
  endDate: null,
  startTime: null,
  endTime: null,
  tz: null,
  countryCode: "RU",
  tripId: "t1",
  cityId: "c1",
  venue: null,
  placeId: null,
  url: null,
  price: null,
  currency: null,
  source: "manual",
  sources: [],
  status: "suggested",
  notes: null,
  itineraryItemId: null,
  bookingId: null,
  ...p,
});

const RU_2027: NagerHoliday[] = [
  { date: "2027-01-01", name: "New Year's Day", localName: "Новый год", countryCode: "RU", global: true },
  { date: "2027-02-23", name: "Defender of the Fatherland Day", localName: "День защитника Отечества", countryCode: "RU", global: true },
  { date: "2027-03-08", name: "International Women's Day", localName: "Международный женский день", countryCode: "RU", global: true },
  { date: "2027-02-25", name: "Regional day", localName: null, countryCode: "RU", global: false, counties: ["RU-TA"] },
];

describe("public holidays", () => {
  it("puts Russia's 23 February on a winter trip, with the city of that day", () => {
    const rows = holidayEvents(
      [{ tripCountryId: "tc1", tripId: "t1", countryCode: "ru", arrive: "2027-02-18", depart: "2027-03-01" }],
      [
        { id: "moscow", trip_country_id: "tc1", arrive_date: "2027-02-18", depart_date: "2027-02-22" },
        { id: "kazan", trip_country_id: "tc1", arrive_date: "2027-02-22", depart_date: "2027-03-01" },
      ],
      new Map([["RU:2027", RU_2027]]),
    );
    expect(rows.map((r) => r.start_date)).toEqual(["2027-02-23"]);
    expect(rows[0]).toMatchObject({ title: "Defender of the Fatherland Day", country_code: "RU", city_id: "kazan", source: "holiday", notes: "День защитника Отечества" });
    expect(rows[0]!.source_ref).toBe("t1:RU:2027-02-23:Defender of the Fatherland Day");
  });

  it("keeps only nationwide holidays and spans years", () => {
    expect(nationwide(RU_2027).map((h) => h.date)).not.toContain("2027-02-25");
    expect(yearsBetween("2026-12-28", "2027-01-05")).toEqual([2026, 2027]);
  });

  it("warns 7 days ahead only when that day has plans", () => {
    const h = ev({ id: "h1", category: "holiday", source: "holiday", title: "Defender of the Fatherland Day" });
    expect(holidayAlerts([h], new Set(["t1:2027-02-23"]), "2027-02-17")).toHaveLength(1);
    expect(holidayAlerts([h], new Set(), "2027-02-17")).toHaveLength(0);
    expect(holidayAlerts([h], new Set(["t1:2027-02-23"]), "2027-02-10")).toHaveLength(0);
    expect(holidayAlerts([{ ...h, status: "dismissed" }], new Set(["t1:2027-02-23"]), "2027-02-17")).toHaveLength(0);
  });
});

describe("AI events", () => {
  const ai = aiEventsSchema.parse({
    events: [
      { title: "Kazan Winter Festival", category: "festival", start_date: "2027-02-24", end_date: null, start_time: null, venue: null, price: null, currency: null, sources: ["https://kazan.example/festival?utm_source=x"] },
      { title: "Made up gig", category: "concert", start_date: "2027-02-24", end_date: null, start_time: null, venue: null, price: null, currency: null, sources: ["https://invented.example/"] },
      { title: "Too late", category: "market", start_date: "2027-04-01", end_date: null, start_time: null, venue: null, price: null, currency: null, sources: ["https://kazan.example/festival"] },
    ],
  }).events;

  it("keeps only events whose source the search returned, inside the stay", () => {
    const out = verifiedAiEvents(ai, [{ url: "https://kazan.example/festival", title: "Festival" }], { start: "2027-02-22", end: "2027-03-01" });
    expect(out.map((e) => e.title)).toEqual(["Kazan Winter Festival"]);
    expect(out[0]!.sources).toEqual([{ url: "https://kazan.example/festival", title: "Festival" }]);
  });

  it("refuses an event without a source", () => {
    expect(aiEventsSchema.safeParse({ events: [{ title: "x", category: "other", start_date: "2027-02-24", end_date: null, start_time: null, venue: null, price: null, currency: null, sources: [] }] }).success).toBe(false);
  });

  it("matches the same event across sources", () => {
    expect(isSameEvent(ev({ title: "Kazan Winter Festival" }), ev({ title: "Kazan Winter Festival 2027" }))).toBe(true);
    expect(isSameEvent(ev({ title: "Kazan Winter Festival" }), ev({ title: "Kazan Winter Festival", cityId: "c2" }))).toBe(false);
  });
});

describe("Ticketmaster", () => {
  it("maps events and ignores a malformed answer", () => {
    const rows = mapTicketmaster({
      _embedded: {
        events: [
          {
            id: "tm1",
            name: "Big Concert",
            url: "https://www.ticketmaster.com/e/tm1",
            dates: { start: { localDate: "2027-02-24", localTime: "19:30:00" }, timezone: "Europe/Moscow" },
            classifications: [{ segment: { name: "Music" }, genre: { name: "Rock" } }],
            priceRanges: [{ min: 30, currency: "EUR" }],
            _embedded: { venues: [{ name: "Arena" }] },
          },
        ],
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source_ref: "tm1", title: "Big Concert", category: "concert", start_date: "2027-02-24", venue: "Arena" });
    expect(mapTicketmaster({ nope: true })).toEqual([]);
  });
});

describe("Going events", () => {
  it("warns when a timed stop overlaps", () => {
    const e = ev({ startTime: "19:00", endTime: "21:00", status: "going" });
    const stops = [
      { id: "s1", title: "Dinner", date: "2027-02-23", start: "20:00", end: "21:30" },
      { id: "s2", title: "Breakfast", date: "2027-02-23", start: "08:00", end: "09:00" },
      { id: "s3", title: "Other day", date: "2027-02-24", start: "19:00", end: null },
    ];
    expect(eventConflicts(e, stops).map((s) => s.id)).toEqual(["s1"]);
    expect(eventConflicts({ ...e, itineraryItemId: "s1" }, stops)).toEqual([]);
    expect(eventConflicts({ ...e, startTime: null }, stops)).toEqual([]);
  });

  it("reminds the day before and 2 hours before", () => {
    expect(reminderMoments({ id: "e1", startDate: "2027-03-01", startTime: "01:00" })).toEqual([
      { id: "e1:day", kind: "day_before", at: "2027-02-28T09:00" },
      { id: "e1:2h", kind: "two_hours", at: "2027-02-28T23:00" },
    ]);
    const row = { id: "e1", title: "Gig", startDate: "2027-02-23", startTime: "19:00", tz: "Europe/Moscow", cityName: "Kazan", href: "/events" };
    expect(dueNow([row], [], () => "2027-02-23T17:30").map((m) => m.id)).toEqual(["e1:day", "e1:2h"]);
    expect(dueNow([row], ["e1:day"], () => "2027-02-23T17:30").map((m) => m.id)).toEqual(["e1:2h"]);
    expect(dueNow([row], [], () => "2027-02-23T19:30")).toEqual([]);
    expect(dueNow([row], [], () => "2027-02-22T08:00")).toEqual([]);
  });

  it("groups by date, holidays first", () => {
    const g = groupByDate([ev({ id: "a", startTime: "10:00" }), ev({ id: "h", category: "holiday" }), ev({ id: "b", startDate: "2027-02-24" })]);
    expect(g.map((x) => [x.date, x.events.map((e) => e.id)])).toEqual([
      ["2027-02-23", ["h", "a"]],
      ["2027-02-24", ["b"]],
    ]);
  });
});

describe("inspiration heads-up", () => {
  it("asks for a review in the 30 days before a trip", () => {
    const trips = [{ id: "t1", title: "Russia Winter 2027", start_date: "2027-02-18", end_date: "2027-03-01", status: "planning" }];
    expect(inspirationAlerts(new Map([["t1", 3]]), trips, "2027-01-25")).toHaveLength(1);
    expect(inspirationAlerts(new Map([["t1", 3]]), trips, "2026-12-01")).toHaveLength(0);
    expect(inspirationAlerts(new Map(), trips, "2027-01-25")).toHaveLength(0);
  });
});
