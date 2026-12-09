import { describe, expect, it } from "vitest";
import { formatOpeningHours, mapPoiCategory, normalizeWebsite } from "@/lib/poi";
import { similarPlaces } from "@/lib/place-duplicates";
import { mustSeeAlerts, ticketAlerts } from "@/lib/alerts";
import { fromTomTom, tomtomUrl } from "@/lib/geocode";
import { DEFAULT_PLACE_FILTERS, filterPlaceList, parsePlaceFilters, placeFiltersToParams, sortPlaces } from "@/lib/place-list";

describe("POI category mapping", () => {
  it("maps TomTom categories to ours", () => {
    expect(mapPoiCategory(["museum"])).toBe("museum");
    expect(mapPoiCategory(["restaurant"])).toBe("food");
    expect(mapPoiCategory(["CAFE_PUB"])).toBe("cafe");
    expect(mapPoiCategory(["night_club"])).toBe("nightlife");
    expect(mapPoiCategory(["park_recreation_area"])).toBe("nature");
    expect(mapPoiCategory(["hotel_motel"])).toBe("stay");
    expect(mapPoiCategory(["important_tourist_attraction"])).toBe("sight");
    expect(mapPoiCategory(["shopping_center"])).toBe("shopping");
    expect(mapPoiCategory(["airport"])).toBe("transport");
    expect(mapPoiCategory(["amusement_park"])).toBe("activity");
  });
  it("says nothing when it does not know", () => {
    expect(mapPoiCategory(["xyz"])).toBeNull();
    expect(mapPoiCategory([])).toBeNull();
  });
});

describe("opening hours text", () => {
  const range = (date: string, from: [number, number], to: [number, number]) => ({ startTime: { date, hour: from[0], minute: from[1] }, endTime: { date, hour: to[0], minute: to[1] } });
  it("folds identical days", () => {
    const week = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"];
    expect(formatOpeningHours({ timeRanges: week.map((d) => range(d, [9, 0], [18, 0])) })).toBe("Daily 09:00–18:00");
    expect(formatOpeningHours({ timeRanges: [...week.slice(0, 5).map((d) => range(d, [9, 0], [17, 0])), range(week[5]!, [10, 0], [14, 0])] })).toBe("Mon–Fri 09:00–17:00, Sat 10:00–14:00");
  });
  it("is null without hours", () => {
    expect(formatOpeningHours(null)).toBeNull();
    expect(formatOpeningHours({ timeRanges: [] })).toBeNull();
  });
  it("adds a scheme to a website", () => {
    expect(normalizeWebsite("www.hermitagemuseum.org")).toBe("https://www.hermitagemuseum.org");
    expect(normalizeWebsite("http://a.b")).toBe("http://a.b");
    expect(normalizeWebsite(" ")).toBeNull();
  });
});

describe("POI search request", () => {
  it("asks for points of interest near the city, with opening hours", () => {
    const url = tomtomUrl({ q: "hermitage", layer: "any", lat: 59.9, lng: 30.3, poi: true }, "K");
    expect(url.searchParams.get("idxSet")).toBe("POI");
    expect(url.searchParams.get("openingHours")).toBe("nextSevenDays");
    expect(url.searchParams.get("radius")).toBe("30000");
    expect(tomtomUrl({ q: "x", layer: "any" }, "K").searchParams.has("openingHours")).toBe(false);
  });
  it("keeps phone, website, hours and categories from a result", () => {
    const r = fromTomTom({ type: "POI", id: "1", position: { lat: 1, lon: 2 }, poi: { name: "Hermitage", categories: ["museum"], phone: "+7 812 1", url: "www.h.org", classifications: [{ code: "MUSEUM" }] }, address: { freeformAddress: "Palace Sq 2, Saint Petersburg" } });
    expect(r).toMatchObject({ name: "Hermitage", phone: "+7 812 1", url: "https://www.h.org", categories: ["museum", "MUSEUM"], address: "Palace Sq 2, Saint Petersburg" });
  });
});

describe("duplicate check", () => {
  const saved = [{ id: "s1", city_id: "c", name: "Red Square", lat: 55.7539, lng: 37.6208 }, { id: "s2", city_id: "c", name: "GUM", lat: 55.7547, lng: 37.6215 }];
  it("finds a similar name, ignoring case and accents", () => {
    expect(similarPlaces({ name: "red SQUARE", city_id: "c" }, saved).map((p) => p.id)).toEqual(["s1"]);
    expect(similarPlaces({ name: "Café Pouchkine", city_id: "c" }, [{ id: "x", city_id: "c", name: "Cafe Pouchkine", lat: null, lng: null }])).toHaveLength(1);
  });
  it("finds a pin within 100 m whatever the name", () => {
    expect(similarPlaces({ name: "Krasnaya", city_id: "c", lat: 55.7536, lng: 37.6205 }, saved).map((p) => p.id)).toEqual(["s1"]);
    expect(similarPlaces({ name: "Krasnaya", city_id: "c", lat: 55.7600, lng: 37.6300 }, saved)).toEqual([]);
  });
});

describe("tickets and must-see in Heads-up", () => {
  const today = "2027-02-01";
  const p = (id: string, extra = {}) => ({ id, name: id, city_id: "c", ticket_needed: true, ticket_booked: false, ...extra });
  it("makes a day within 14 days its own, urgent item and folds the rest into one line", () => {
    const sched: Record<string, { dayNumber: number; date: string | null }[]> = { a: [{ dayNumber: 2, date: "2027-02-03" }], b: [{ dayNumber: 9, date: "2027-02-10" }], c: [{ dayNumber: 30, date: "2027-03-20" }] };
    const out = ticketAlerts([p("a"), p("b"), p("c"), p("d"), p("e", { ticket_booked: true }), p("f", { ticket_needed: false })], (id) => sched[id] ?? [], today);
    expect(out.find((x) => x.id === "ticket-a")?.level).toBe("danger");
    expect(out.find((x) => x.id === "ticket-b")?.level).toBe("warning");
    const rest = out.find((x) => x.id === "tickets-to-book");
    expect(rest?.title).toBe("2 tickets to book");
    expect(rest?.href).toBe("/places?tickets=1");
    expect(out).toHaveLength(3);
  });
  it("lists unscheduled must-see places", () => {
    const out = mustSeeAlerts([p("a", { must_see: true }), p("b", { must_see: true }), p("c")], new Set(["b"]));
    expect(out[0]?.title).toBe("1 must-see place not on your itinerary");
    expect(mustSeeAlerts([p("a")], new Set())).toEqual([]);
  });
});

describe("ticket and must-see filters and sort", () => {
  const base = { address: null, city_id: "c", city_name: "C", category: "sight", status: "want", lat: null, lng: null, cover_path: null };
  const list = [
    { ...base, id: "a", name: "a", must_see: false, ticket_needed: true, ticket_booked: false },
    { ...base, id: "b", name: "b", must_see: true, ticket_needed: true, ticket_booked: true },
    { ...base, id: "c", name: "c", must_see: true },
  ];
  const ctx = { cities: [{ id: "c", trip_country_id: "k" }], scheduled: new Set<string>() };
  it("filters", () => {
    expect(filterPlaceList(list, { ...DEFAULT_PLACE_FILTERS, ticketsToBook: true }, ctx).map((p) => p.id)).toEqual(["a"]);
    expect(filterPlaceList(list, { ...DEFAULT_PLACE_FILTERS, mustSee: true }, ctx).map((p) => p.id)).toEqual(["b", "c"]);
  });
  it("puts must-see first and keeps the order otherwise", () => {
    expect(sortPlaces(list, "must").map((p) => p.id)).toEqual(["b", "c", "a"]);
    expect(sortPlaces(list, "default").map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
  it("lives in the address", () => {
    const f = { ...DEFAULT_PLACE_FILTERS, ticketsToBook: true, mustSee: true, sort: "must" as const };
    const q = placeFiltersToParams(f);
    expect(q.toString()).toBe("tickets=1&must=1&sort=must");
    expect(parsePlaceFilters(q, { countryIds: [], cities: [] })).toMatchObject({ ticketsToBook: true, mustSee: true, sort: "must" });
  });
});
