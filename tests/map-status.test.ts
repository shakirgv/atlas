import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countryStates, isDreamTrip, mapStatusOf, statusCounts, strongerMapStatus, type StatusEntry } from "@/lib/map-status";
import { mapView, routeFromLegs, type MapTrip } from "@/lib/map-trips";
import { STATUS_PALETTE } from "@/lib/status-palette";
import { buildTripLegs } from "@/lib/trip-legs";

const e = (tripId: string, code: string, status: string, id = `${tripId}:${code}`): StatusEntry => ({ tripId, tripCountryId: id, code, status, arrive: null, depart: null });

describe("map statuses", () => {
  it("turns planned and wishlist countries of a dream trip into Dream, but keeps visited", () => {
    expect(mapStatusOf("planned", true)).toBe("dream");
    expect(mapStatusOf("wishlist", true)).toBe("dream");
    expect(mapStatusOf("visited", true)).toBe("visited");
    expect(mapStatusOf("planned", false)).toBe("planned");
  });

  it("ranks visited > planned > wishlist > dream", () => {
    expect(strongerMapStatus("dream", "wishlist")).toBe("wishlist");
    expect(strongerMapStatus("planned", "dream")).toBe("planned");
    expect(strongerMapStatus(undefined, "dream")).toBe("dream");
  });

  it("knows a dream trip by its status", () => {
    expect(isDreamTrip({ status: "dreaming" })).toBe(true);
    expect(isDreamTrip({ status: "planning" })).toBe(false);
  });

  it("keeps a world tour of dreams from painting every country as planned", () => {
    const entries = [e("real", "KZ", "planned"), e("real", "TR", "visited"), ...["FR", "JP", "KZ", "BR"].map((c) => e("tour", c, "planned"))];
    const states = countryStates(entries, { dreamTrips: new Set(["tour"]) });
    expect(statusCounts(states)).toEqual({ visited: 1, planned: 1, wishlist: 0, dream: 3 });
    expect(states.KZ!.status).toBe("planned");
    expect(states.FR!.status).toBe("dream");
  });

  it("shows the trip in focus on the hover card when the status ties", () => {
    const states = countryStates([e("a", "IT", "planned"), e("b", "IT", "planned")], { dreamTrips: new Set(), tripTitles: new Map([["a", "A"], ["b", "B"]]), prefer: new Set(["b"]) });
    expect(states.IT!.tripTitle).toBe("B");
  });

  it("limits the states to the given trips", () => {
    expect(Object.keys(countryStates([e("a", "IT", "planned"), e("b", "FR", "visited")], { dreamTrips: new Set(), onlyTrips: new Set(["a"]) }))).toEqual(["IT"]);
  });
});

describe("map views", () => {
  const legs = buildTripLegs({ stops: [{ key: "ala", name: "Almaty", lat: 43.24, lng: 76.95, tripCountryId: "kz", countryCode: "KZ", arrive: null, depart: null, transport: "flight" }], home: { name: "Baku", lat: 40.41, lng: 49.87 } });
  const trip = (id: string, dream: boolean, codes: string[]): MapTrip => ({
    id,
    title: id,
    status: dream ? "dreaming" : "planning",
    dream,
    start: null,
    end: null,
    countries: codes.map((c) => ({ id: `${id}:${c}`, code: c, name: c, flag: "", status: "planned", arrive: null, depart: null, transport: null, cities: 0 })),
    route: routeFromLegs(legs),
    cities: [],
    legs,
  });
  const trips = [trip("real", false, ["KZ"]), trip("tour", true, ["FR", "JP", "KZ"])];

  it("'This trip' covers only the trip in focus", () => {
    const v = mapView(trips, "trip", "real", false);
    expect(Object.keys(v.states)).toEqual(["KZ"]);
    expect(v.routes).toHaveLength(1);
  });

  it("'All time' counts dreams apart and keeps their routes off the map", () => {
    const v = mapView(trips, "all", "real", false);
    expect(v.counts).toEqual({ visited: 0, planned: 1, wishlist: 0, dream: 2 });
    expect(v.routes).toHaveLength(1);
    expect(mapView(trips, "all", "real", true).routes).toHaveLength(2);
  });

  it("draws the way home as a faint ghost until it is booked", () => {
    const route = routeFromLegs(legs);
    expect(route.map((p) => p.name)).toEqual(["Baku", "Almaty", "Baku"]);
    expect(route.at(-1)).toMatchObject({ home: true, ret: true, ghost: true });
  });
});

describe("status palette", () => {
  it("matches the CSS variables in app/globals.css", () => {
    const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
    const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
    for (const [theme, selector] of [["light", ":root"], ["dark", ".dark"]] as const) {
      const text = block(selector);
      for (const [status, hex] of Object.entries(STATUS_PALETTE[theme])) {
        expect(text, `${theme} --${status}`).toMatch(new RegExp(`--${status}: ${hex};`, "i"));
      }
    }
  });
});
