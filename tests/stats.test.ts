import { describe, expect, it } from "vitest";
import { BADGES, badgeFacts, badgeStates, closestBadges, recentlyEarned, sortByProgress, type BadgeState } from "@/lib/badges";
import { SEVEN_CONTINENTS, UN_COUNTRIES_BY_CONTINENT, continentOfCountry } from "@/lib/continents";
import { buildModel, calendar, computeStats, dayCount, distanceStats, nextMilestone, parseYear, phaseOn, statsYears, timeline, tripPhase, type StatsInput, type StatsTrip } from "@/lib/stats";

const TODAY = "2026-12-08";

const trip = (id: string, start: string | null, end: string | null, status = "planning", extra: Partial<StatsTrip> = {}): StatsTrip => ({ id, title: id, status, start, end, travellers: null, ...extra });

function input(over: Partial<StatsInput> = {}): StatsInput {
  return {
    today: TODAY,
    currency: "AZN",
    home: { name: "Baku", lat: 40.4, lng: 49.87 },
    trips: [],
    stays: [],
    cities: [],
    places: [],
    expenses: [],
    legs: [],
    ...over,
  };
}

/** A past trip to France + Greenland, a future trip to Japan, a dream world tour, and an ongoing trip in Georgia → Armenia. */
const sample = () =>
  input({
    trips: [
      trip("past", "2025-06-01", "2025-06-10", "completed"),
      trip("future", "2027-03-01", "2027-03-05"),
      trip("dream", "2030-01-01", "2030-12-31", "dreaming"),
      trip("now", "2026-12-01", "2026-12-20", "ongoing"),
    ],
    stays: [
      { id: "s1", tripId: "past", code: "FR", arrive: "2025-06-01", depart: "2025-06-07" },
      { id: "s2", tripId: "past", code: "GL", arrive: "2025-06-07", depart: "2025-06-10" },
      { id: "s3", tripId: "future", code: "JP", arrive: "2027-03-01", depart: "2027-03-05" },
      { id: "s4", tripId: "dream", code: "BR", arrive: "2030-01-01", depart: "2030-06-01" },
      { id: "s5", tripId: "dream", code: "AU", arrive: null, depart: null },
      { id: "s6", tripId: "now", code: "GE", arrive: "2026-12-01", depart: "2026-12-10" },
      { id: "s7", tripId: "now", code: "AM", arrive: "2026-12-10", depart: "2026-12-20" },
    ],
    cities: [
      { id: "c1", tripId: "past", stayId: "s1", name: "Paris", code: "FR", lat: 48.85, lng: 2.35, arrive: "2025-06-01", depart: "2025-06-04", elevation: null },
      { id: "c2", tripId: "past", stayId: "s2", name: "Nuuk", code: "GL", lat: 64.18, lng: -51.7, arrive: "2025-06-07", depart: "2025-06-10", elevation: null },
      { id: "c3", tripId: "future", stayId: "s3", name: "Tokyo", code: "JP", lat: 35.68, lng: 139.7, arrive: "2027-03-01", depart: "2027-03-05", elevation: null },
      { id: "c4", tripId: "dream", stayId: "s4", name: "Rio", code: "BR", lat: -22.9, lng: -43.2, arrive: null, depart: null, elevation: null },
      { id: "c5", tripId: "now", stayId: "s6", name: "Tbilisi", code: "GE", lat: 41.7, lng: 44.8, arrive: "2026-12-01", depart: "2026-12-10", elevation: 500 },
      { id: "c6", tripId: "now", stayId: "s7", name: "Yerevan", code: "AM", lat: 40.18, lng: 44.5, arrive: "2026-12-10", depart: "2026-12-20", elevation: 990 },
    ],
    places: [
      { id: "p1", tripId: "past", cityId: "c1", name: "Louvre", code: "FR" },
      { id: "p2", tripId: "dream", cityId: "c4", name: "Sugarloaf", code: "BR" },
      { id: "p3", tripId: "future", cityId: "c3", name: "Senso-ji", code: "JP" },
    ],
    expenses: [
      { id: "e1", tripId: "past", code: "FR", category: "food", kind: "actual", amount: 700, date: "2025-06-02" },
      { id: "e2", tripId: "dream", code: "BR", category: "food", kind: "actual", amount: 9999, date: "2030-01-02" },
      { id: "e3", tripId: "future", code: "JP", category: "flights", kind: "planned", amount: 1500, date: "2027-03-01" },
      { id: "e4", tripId: "now", code: "GE", category: "food", kind: "actual", amount: 80, date: "2026-12-02" },
    ],
    legs: [
      { tripId: "past", date: "2025-06-01", mode: "flight", km: 4000, fromOffset: 240, toOffset: 120 },
      { tripId: "past", date: "2025-06-10", mode: "flight", km: 6000, fromOffset: -120, toOffset: 240 },
      { tripId: "dream", date: "2030-01-01", mode: "flight", km: 12000, fromOffset: 240, toOffset: -180 },
      { tripId: "future", date: "2027-03-01", mode: "flight", km: 7700, fromOffset: 240, toOffset: 540 },
      { tripId: "now", date: "2026-12-01", mode: "car", km: 500, fromOffset: 240, toOffset: 240 },
      { tripId: "now", date: "2026-12-10", mode: "bus", km: 270, fromOffset: 240, toOffset: 240 },
    ],
  });

describe("trip phases", () => {
  it("calls a trip completed only when its end is past, and never a dream", () => {
    expect(tripPhase({ status: "planning", start: "2025-01-01", end: "2025-01-05" }, TODAY)).toBe("completed");
    expect(tripPhase({ status: "completed", start: "2027-01-01", end: "2027-01-05" }, TODAY)).toBe("planned");
    expect(tripPhase({ status: "dreaming", start: "2020-01-01", end: "2020-01-05" }, TODAY)).toBe("dream");
    expect(tripPhase({ status: "planning", start: "2026-12-01", end: "2026-12-20" }, TODAY)).toBe("ongoing");
    expect(tripPhase({ status: "completed", start: null, end: null }, TODAY)).toBe("completed");
    expect(tripPhase({ status: "cancelled", start: "2020-01-01", end: "2020-01-02" }, TODAY)).toBe("cancelled");
  });

  it("splits an ongoing trip at today", () => {
    expect(phaseOn("ongoing", "2026-12-08", TODAY)).toBe("completed");
    expect(phaseOn("ongoing", "2026-12-09", TODAY)).toBe("planned");
    expect(phaseOn("dream", "2020-01-01", TODAY)).toBeNull();
  });

  it("counts days inclusively", () => {
    expect(dayCount("2025-06-01", "2025-06-10")).toBe(10);
    expect(dayCount("2025-06-10", "2025-06-01")).toBe(0);
    expect(dayCount(null, "2025-06-01")).toBe(0);
  });
});

describe("stats view", () => {
  const m = buildModel(sample());
  const all = computeStats(m, "all");

  it("counts visited countries from completed data only, territories apart", () => {
    // FR (past) + GE (ongoing, started). GL is a territory. AM starts after today: planned.
    expect(all.countries.visited).toBe(2);
    expect(all.countries.territories).toBe(1);
    expect(all.countries.visitedCodes.sort()).toEqual(["FR", "GE", "GL"]);
    expect(all.countries.planned).toBe(2); // JP, AM; never BR or AU (dream)
    expect(all.countries.worldPct).toBeCloseTo((2 / 195) * 100);
  });

  it("caps planned countries at what's left of the 195", () => {
    const codes = ["FR", "DE", "IT"];
    const many = buildModel(input({ trips: [trip("f", "2027-01-01", "2027-01-02")], stays: codes.map((c, i) => ({ id: `x${i}`, tripId: "f", code: c, arrive: "2027-01-01", depart: "2027-01-02" })) }));
    expect(computeStats(many, "all").countries.planned).toBe(3);
  });

  it("has 7 continents whose totals add up to 195", () => {
    expect(SEVEN_CONTINENTS).toHaveLength(7);
    expect(all.continents.reduce((s, c) => s + c.total, 0)).toBe(195);
    expect(Object.values(UN_COUNTRIES_BY_CONTINENT).flat()).toHaveLength(195);
    expect(continentOfCountry("BR")).toBe("South America");
    expect(continentOfCountry("MX")).toBe("North America");
    expect(continentOfCountry("AQ")).toBe("Antarctica");
    // FR → Europe, GE → Asia, GL (territory) → North America.
    expect(all.continentsVisited).toBe(3);
  });

  it("leaves dream trips out of cities, places, money and distance", () => {
    expect(all.cities).toEqual({ visited: 3, planned: 2 }); // Paris, Nuuk, Tbilisi | Tokyo, Yerevan
    expect(all.places).toEqual({ visited: 1, planned: 1 });
    expect(all.spending.total).toBe(780);
    expect(all.spending.planned).toBe(1500);
    expect(all.distance.completed.km).toBe(10_500);
    expect(all.distance.planned.km).toBe(7_970);
  });

  it("builds records from completed trips, and planned ones apart", () => {
    expect(all.records.completed.longestTrip).toEqual({ id: "past", title: "past", days: 10 });
    expect(all.records.completed.longestStay?.code).toBe("GE");
    expect(all.records.planned.longestTrip?.id).toBe("now"); // 12 future days of the ongoing trip
    const empty = computeStats(buildModel(input({ trips: [trip("d", "2020-01-01", "2020-01-09", "dreaming")], stays: [{ id: "a", tripId: "d", code: "IT", arrive: "2020-01-01", depart: "2020-01-09" }] })), "all");
    expect(empty.records.completed).toEqual({ longestTrip: null, mostVisited: null, longestStay: null });
  });

  it("counts days on the road up to today", () => {
    // 10 days in June 2025 + 1..8 December 2026.
    expect(all.days.completed).toBe(18);
    expect(all.trips).toEqual({ completed: 2, planned: 2 });
  });

  it("filters by year", () => {
    const y25 = computeStats(m, 2025);
    expect(y25.countries.visited).toBe(1);
    expect(y25.days.completed).toBe(10);
    expect(y25.spending.total).toBe(700);
    const y27 = computeStats(m, 2027);
    expect(y27.countries.visited).toBe(0);
    expect(y27.countries.planned).toBe(1);
    expect(statsYears(m)).toEqual([2027, 2026, 2025]); // 2030 has only a dream trip
    expect(parseYear("2027", statsYears(m))).toBe(2027);
    expect(parseYear("1999", statsYears(m))).toBe("all");
  });

  it("finds extreme points among completed cities", () => {
    const ex = all.extremes.completed;
    expect(ex.find((e) => e.kind === "north")?.city).toBe("Nuuk");
    expect(ex.find((e) => e.kind === "south")?.city).toBe("Tbilisi");
    expect(ex.find((e) => e.kind === "farthest")?.city).toBe("Nuuk");
    expect(ex.find((e) => e.kind === "highest")?.city).toBe("Tbilisi");
  });

  it("works out per-day spend by country", () => {
    const fr = all.spending.byCountry.find((r) => r.key === "FR")!;
    expect(fr.days).toBe(7);
    expect(fr.perDay).toBeCloseTo(100);
  });

  it("builds the timeline and the calendar", () => {
    const t = timeline(m);
    expect(t.find((y) => y.year === 2026)).toMatchObject({ completedDays: 8, plannedDays: 12 });
    expect(t.find((y) => y.year === 2030)).toBeUndefined();
    const cal = calendar(m, 2025);
    expect(cal.weeks.every((w) => w.length === 7)).toBe(true);
    expect(cal.months).toHaveLength(12);
    expect(cal.months[5]).toMatchObject({ completed: 10, planned: 0 });
  });
});

describe("distances", () => {
  it("sums km, flights, hours in the air and time zones", () => {
    const d = distanceStats([
      { mode: "flight", km: 4000, fromOffset: 240, toOffset: 60 },
      { mode: "flight", km: 4000, fromOffset: 60, toOffset: 240 },
      { mode: "train", km: 400, fromOffset: 60, toOffset: 60 },
    ]);
    expect(d.km).toBe(8400);
    expect(d.flights).toBe(2);
    expect(d.airHours).toBeCloseTo(8000 / 800 + 1);
    expect(d.timeZones).toBe(6);
    expect(d.earthLaps).toBeCloseTo(8400 / 40075);
  });
});

describe("milestones and badges", () => {
  it("names the next country milestone", () => {
    expect(nextMilestone(0)).toEqual({ target: 1, toGo: 1 });
    expect(nextMilestone(1)).toEqual({ target: 5, toGo: 4 });
    expect(nextMilestone(195)).toBeNull();
  });

  it("unlocks badges from completed data only, dated when the trip ended", () => {
    const m = buildModel(sample());
    const b = Object.fromEntries(badgeStates(m, "all").map((s) => [s.def.id, s]));
    expect(b["first-trip"]!.earned).toBe("2025-06-10");
    expect(b["distance"]!.tierDates[0]).toBe("2025-06-10");
    expect(b["distance"]!.tier).toBe(1);
    expect(b["winter"]!.earned).toBe(TODAY); // the ongoing December trip
    expect(b["countries"]!.earned).toBeNull();
    expect(b["countries"]!.value).toBe(2);
    expect(b["countries"]!.next).toBe(5);
    const before = Object.fromEntries(badgeStates(m, 2025).map((s) => [s.def.id, s]));
    expect(before["winter"]!.earned).toBeNull();
  });

  it("gives the solo badge only for a finished solo trip", () => {
    const m = buildModel(input({ trips: [trip("a", "2025-01-01", "2025-01-03", "completed", { travellers: 1 }), trip("b", "2027-01-01", "2027-01-03", "planning", { travellers: 1 })] }));
    expect(badgeStates(m, "all").find((s) => s.def.id === "solo")!.earned).toBe("2025-01-03");
  });
});

describe("achievements", () => {
  const ids = (m: ReturnType<typeof buildModel>) => new Set(m.trips.map((t) => t.id));
  const byId = (states: BadgeState[]) => Object.fromEntries(states.map((s) => [s.def.id, s]));

  it("keeps every badge id unique, each in a category with rising tiers", () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) {
      expect(b.tiers.length).toBeGreaterThan(0);
      expect(b.tiers.length).toBeLessThanOrEqual(4);
      expect([...b.tiers].sort((x, y) => x - y)).toEqual([...b.tiers]);
    }
  });

  it("climbs tiers and shows progress to the next one", () => {
    const codes = ["FR", "DE", "IT", "ES", "PT", "NL", "BE"];
    const m = buildModel(input({ trips: [trip("a", "2025-01-01", "2025-01-10", "completed")], stays: codes.map((c, i) => ({ id: `s${i}`, tripId: "a", code: c, arrive: "2025-01-01", depart: "2025-01-02" })) }));
    const c = byId(badgeStates(m, "all"))["countries"]!;
    expect(c.tier).toBe(1); // Bronze at 5
    expect(c.next).toBe(10);
    expect(c.progress).toBeCloseTo(2 / 5);
    expect(c.tierDates).toEqual(["2025-01-10", null, null, null]);
  });

  it("works out country, city and distance facts from completed trips only", () => {
    const m = buildModel(
      input({
        trips: [trip("a", "2025-12-29", "2026-01-02", "completed"), trip("dream", "2025-01-01", "2025-01-05", "dreaming")],
        stays: [
          ...["GE", "AM", "TR", "IR", "RU"].map((c, i) => ({ id: `n${i}`, tripId: "a", code: c, arrive: "2025-12-29", depart: "2026-01-02" })),
          { id: "aq", tripId: "dream", code: "AQ", arrive: "2025-01-01", depart: "2025-01-05" },
        ],
        cities: [
          { id: "c1", tripId: "a", stayId: "n4", name: "Murmansk", code: "RU", lat: 68.97, lng: 33.08, arrive: "2025-12-30", depart: "2025-12-31", elevation: null },
          { id: "c2", tripId: "dream", stayId: "aq", name: "Base", code: "AQ", lat: -77, lng: 166, arrive: null, depart: null, elevation: null },
        ],
        legs: [
          { tripId: "a", date: "2025-12-29", mode: "train", km: 6000, fromOffset: 240, toOffset: 180 },
          { tripId: "a", date: "2026-01-02", mode: "bus", km: 100, fromOffset: 180, toOffset: -240 },
        ],
      }),
    );
    const f = badgeFacts(m, ids(m), TODAY);
    expect(f.neighbours).toBe(5);
    expect(f.arcticCity).toBe(true);
    expect(f.antarctica).toBe(false); // only on a dream trip
    expect(f.southernCity).toBe(false);
    expect(f.longestLegKm).toBe(6000);
    expect(f.maxTimeZonesInTrip).toBe(8);
    expect(f.trainLegs).toBe(1);
    expect(f.overlandTrip).toBe(true);
    expect(f.newYearsEve).toBe(true);
    expect(f.weekendTrip).toBe(false); // 5 days
    expect(f.maxTripsInYear).toBe(1);
  });

  it("counts time, money, places, memories and planning", () => {
    const m = buildModel(
      input({
        birthDate: "1990-07-04",
        trips: [trip("a", "2025-07-03", "2025-07-05", "completed", { budget: 500 }), trip("b", "2025-03-01", "2025-03-25", "completed"), trip("c", "2025-10-01", "2025-10-02", "completed")],
        stays: [
          { id: "s1", tripId: "a", code: "FR", arrive: "2025-07-03", depart: "2025-07-05" },
          { id: "s2", tripId: "b", code: "FR", arrive: "2025-03-01", depart: "2025-03-25" },
          { id: "s3", tripId: "c", code: "FR", arrive: "2025-10-01", depart: "2025-10-02" },
        ],
        cities: [{ id: "c1", tripId: "a", stayId: "s1", name: "Paris", code: "FR", lat: 48.8, lng: 2.3, arrive: "2025-07-03", depart: "2025-07-05", elevation: null }],
        places: [
          { id: "p1", tripId: "a", cityId: "c1", name: "Louvre", code: "FR", category: "museum" },
          { id: "p2", tripId: "a", cityId: "c1", name: "Café", code: "FR", category: "cafe" },
          { id: "p3", tripId: "a", cityId: "c1", name: "Park", code: "FR", category: "nature" },
        ],
        expenses: [
          { id: "e1", tripId: "a", code: "FR", category: "food", kind: "actual", amount: 120, date: "2025-07-03", currency: "EUR" },
          { id: "e2", tripId: "a", code: "FR", category: "food", kind: "actual", amount: 10, date: "2025-07-04", currency: "AZN" },
          { id: "e3", tripId: "a", code: "FR", category: "food", kind: "planned", amount: 999, date: "2025-07-04", currency: "USD" },
        ],
        memories: [{ id: "m1", tripId: "a", date: "2025-07-04", photos: 3 }],
        itinerary: ["2025-07-03", "2025-07-04", "2025-07-05"].map((date) => ({ tripId: "a", date, items: 1 })),
      }),
    );
    const f = badgeFacts(m, ids(m), TODAY);
    expect(f.birthdayTrip).toBe(true);
    expect(f.weekendTrip).toBe(true);
    expect(f.longestTripDays).toBe(25);
    expect(f.seasons).toBe(3); // spring, summer, autumn
    expect(f.maxTripsInYear).toBe(3);
    expect(f.maxTripsToCountry).toBe(3);
    expect(f.museums).toBe(1);
    expect(f.foodPlaces).toBe(1);
    expect(f.naturePlaces).toBe(1);
    expect(f.underBudget).toBe(true); // 130 < 500
    expect(f.cheapTrip).toBe(true); // 130 / 3 days
    expect(f.currencies).toBe(2); // planned spending doesn't count
    expect(f.memories).toBe(1);
    expect(f.photos).toBe(3);
    expect(f.fullyPlannedTrip).toBe(true);
  });

  it("respects the year: state as of the end of that year", () => {
    const m = buildModel(input({ trips: [trip("a", "2024-12-30", "2025-01-01", "completed")], memories: [{ id: "m", tripId: "a", date: "2025-01-01", photos: 0 }] }));
    expect(byId(badgeStates(m, 2024))["memories"]!.tier).toBe(0);
    expect(byId(badgeStates(m, 2025))["memories"]!.tier).toBe(1);
  });

  it("sorts locked badges by progress and lists recent unlocks", () => {
    const m = buildModel(sample());
    const states = badgeStates(m, "all");
    const sorted = sortByProgress(states.filter((s) => s.next !== null));
    for (let i = 1; i < sorted.length; i++) expect(sorted[i - 1]!.progress).toBeGreaterThanOrEqual(sorted[i]!.progress);
    expect(closestBadges(states)).toHaveLength(6);
    const recent = recentlyEarned(states);
    expect(recent[0]!.date >= recent.at(-1)!.date).toBe(true);
  });
});
