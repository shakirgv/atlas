import { describe, expect, it } from "vitest";
import { fmtRangeCompact } from "@/lib/dates";
import { withMapLanguage } from "@/lib/map-pins";
import type { TimelineBooking, TimelineStop } from "@/lib/timeline";
import { buildTripLegs, estimateMode, flightHours, nightsOf, stayText, tripTotals, type LegStop } from "@/lib/trip-legs";

const HOME = { name: "Baku", lat: 40.41, lng: 49.87 };
const STOPS: LegStop[] = [
  { key: "city:ast", name: "Astana", lat: 51.17, lng: 71.45, tripCountryId: "kz", countryCode: "KZ", arrive: "2027-03-18", depart: "2027-03-20", transport: "flight" },
  { key: "city:ala", name: "Almaty", lat: 43.24, lng: 76.95, tripCountryId: "kz", countryCode: "KZ", arrive: "2027-03-20", depart: "2027-03-25", transport: "train" },
];
const booking = (b: Partial<TimelineBooking> & Pick<TimelineBooking, "id" | "type" | "title" | "start_at">): TimelineBooking => ({ from_label: null, to_label: null, end_at: null, confirmation_no: null, status: "booked", city_id: null, ...b });

describe("trip legs", () => {
  it("goes home → cities → home, with stays and distances", () => {
    const legs = buildTripLegs({ stops: STOPS, home: HOME });
    expect(legs.map((l) => `${l.from.name}→${l.to.name}`)).toEqual(["Baku→Astana", "Astana→Almaty", "Almaty→Baku"]);
    expect(legs[0]!.to.nights).toBe(2);
    expect(legs[1]!.to.nights).toBe(5);
    expect(legs[0]!.km).toBeGreaterThan(1500);
    expect(legs.at(-1)).toMatchObject({ isReturn: true, booking: null, mode: null, tripCountryId: "kz" });
  });

  it("takes mode, time and booked state from the bookings, once each", () => {
    const bookings = [
      booking({ id: "b1", type: "flight", title: "J2 41 Baku → Astana", from_label: "Baku", to_label: "Astana", start_at: "2027-03-18T08:40:00", confirmation_no: "XK2P" }),
      booking({ id: "b2", type: "train", title: "Talgo", from_label: "Astana", to_label: "Almaty", start_at: "2027-03-20T19:10:00", status: "pending" }),
      booking({ id: "b3", type: "flight", title: "KC 107 Almaty → Baku", from_label: "Almaty", to_label: "Baku", start_at: "2027-03-25T23:55:00" }),
    ];
    const legs = buildTripLegs({ stops: STOPS, home: HOME, bookings });
    expect(legs.map((l) => [l.mode, l.time, l.booking])).toEqual([
      ["flight", "08:40", "booked"],
      ["train", "19:10", "pending"],
      ["flight", "23:55", "booked"],
    ]);
  });

  it("merges an itinerary stop with its booking, and counts an unbooked stop as not booked", () => {
    const days = [{ id: "d1", date: "2027-03-20", city_id: null }];
    const items: TimelineStop[] = [{ id: "s1", day_id: "d1", title: "Train to Almaty", type: "transport", start_time: "19:10:00", done: false, order_index: 0 }];
    const legs = buildTripLegs({ stops: STOPS, home: HOME, days, items });
    expect(legs[1]).toMatchObject({ mode: "train", time: "19:10", booking: null });
    const both = buildTripLegs({ stops: STOPS, home: HOME, days, items, bookings: [booking({ id: "b2", type: "train", title: "Train to Almaty", to_label: "Almaty", start_at: "2027-03-20T19:10:00" })] });
    expect(both[1]).toMatchObject({ mode: "train", booking: "booked" });
  });

  it("finds a flight home the day after check-out", () => {
    const legs = buildTripLegs({ stops: STOPS, home: HOME, bookings: [booking({ id: "r", type: "flight", title: "Home", to_label: "Baku", start_at: "2027-03-26T02:10:00" })] });
    expect(legs.at(-1)).toMatchObject({ isReturn: true, booking: "booked", mode: "flight", date: "2027-03-26" });
  });

  it("has no legs without stops, and no first or return leg without home", () => {
    expect(buildTripLegs({ stops: [], home: HOME })).toEqual([]);
    expect(buildTripLegs({ stops: STOPS, home: null }).map((l) => l.key)).toEqual(["city:ast>city:ala"]);
  });
});

describe("trip totals", () => {
  it("adds distance, flight time, CO₂, cities and nights", () => {
    const legs = buildTripLegs({ stops: STOPS, home: HOME });
    const t = tripTotals(legs);
    const km = legs.reduce((s, l) => s + (l.km ?? 0), 0);
    expect(t.km).toBe(km);
    expect(t.cities).toBe(2);
    expect(t.nights).toBe(7);
    // Baku → Astana is flown; Astana → Almaty by train; the unset way home is long, so it counts as a flight.
    expect(t.flights).toBe(2);
    expect(t.flightHours).toBeCloseTo(flightHours(legs[0]!.km!) + flightHours(legs[2]!.km!), 5);
    expect(t.co2Kg).toBe(Math.round(legs[0]!.km! * 0.15 + legs[1]!.km! * 0.04 + legs[2]!.km! * 0.15));
  });

  it("estimates an unset leg by its length", () => {
    expect(estimateMode({ mode: null, km: 300 })).toBe("car");
    expect(estimateMode({ mode: null, km: 3000 })).toBe("flight");
    expect(flightHours(800)).toBe(1.5);
  });
});

describe("labels", () => {
  it("counts nights and writes stays compactly", () => {
    expect(nightsOf("2027-03-18", "2027-03-20")).toBe(2);
    expect(nightsOf("2027-03-20", null)).toBeNull();
    expect(fmtRangeCompact("2027-03-18", "2027-03-20")).toBe("18–20 Mar");
    expect(fmtRangeCompact("2027-03-28", "2027-04-02")).toBe("28 Mar – 2 Apr");
    expect(stayText({ arrive: "2027-03-20", depart: "2027-03-25", nights: 5 })).toBe("20–25 Mar, 5 nights");
  });
});

describe("map language", () => {
  it("asks TomTom tiles for English labels, replacing the local-name default", () => {
    expect(withMapLanguage("https://a.api.tomtom.com/map/1/tile/basic/main/2/1/1.pbf?key=k&language=NGT")).toBe("https://a.api.tomtom.com/map/1/tile/basic/main/2/1/1.pbf?key=k&language=en-GB");
    expect(withMapLanguage("https://api.tomtom.com/map/1/tile/basic/main/tilejson.json?key=k")).toContain("language=en-GB");
  });

  it("leaves other requests alone", () => {
    const style = "https://api.tomtom.com/style/1/style/22.2.1-*?map=2/basic_street-light&key=k";
    expect(withMapLanguage(style)).toBe(style);
    expect(withMapLanguage("https://example.com/tile/1.pbf")).toBe("https://example.com/tile/1.pbf");
  });
});

describe("withLabelLanguage", () => {
  it("shows English names, falling back to the local one", async () => {
    const { withLabelLanguage } = await import("@/lib/map-pins");
    const style = {
      version: 8,
      layers: [
        { id: "city", type: "symbol", layout: { "text-field": "{name}" } },
        { id: "poi", type: "symbol", layout: { "text-field": "{name}\n{sub_text}" } },
        { id: "state", type: "symbol", layout: { "text-field": ["step", ["zoom"], ["get", "abbr"], 4, ["get", "name"]] } },
        { id: "shield", type: "symbol", layout: { "text-field": "{shield_icon_text_0}" } },
        { id: "water", type: "fill" },
      ],
    };
    const named = ["coalesce", ["get", "name_en-GB"], ["get", "name"]];
    const out = withLabelLanguage(style).layers as { layout?: Record<string, unknown> }[];
    expect(out[0]!.layout!["text-field"]).toEqual(named);
    expect(out[1]!.layout!["text-field"]).toEqual(["concat", named, "\n", ["to-string", ["coalesce", ["get", "sub_text"], ""]]]);
    expect(out[2]!.layout!["text-field"]).toEqual(["step", ["zoom"], ["get", "abbr"], 4, named]);
    expect(out[3]!.layout!["text-field"]).toBe("{shield_icon_text_0}");
    expect(out[4]).toBe(style.layers[4]);
  });
});
