import { describe, expect, it } from "vitest";
import { defaultVisitMinutes, formatDuration, formatHours, nearbyPlaces, plannedMinutes, walkMinutes } from "@/lib/place-visit";

const at = (id: string, lat: number | null, lng: number | null, city = "c") => ({ id, city_id: city, lat, lng });

describe("nearbyPlaces", () => {
  const here = at("a", 55.7539, 37.6208);
  it("lists the nearest others in the same city within 1.5 km, at most three", () => {
    const others = [at("far", 55.8, 37.6), at("n1", 55.7545, 37.6215), at("n2", 55.7600, 37.6208), at("n3", 55.7560, 37.6230), at("n4", 55.7550, 37.6100), at("elsewhere", 55.7545, 37.6215, "other"), at("nopin", null, null)];
    const res = nearbyPlaces(here, others);
    expect(res.map((r) => r.place.id)).toEqual(["n1", "n3", "n2"]);
    expect(res.every((r) => r.km <= 1.5)).toBe(true);
  });
  it("leaves the place itself out and returns nothing without a pin", () => {
    expect(nearbyPlaces(here, [here])).toEqual([]);
    expect(nearbyPlaces(at("x", null, null), [here])).toEqual([]);
  });
  it("walks at 5 km/h", () => {
    expect(walkMinutes(1)).toBe(12);
    expect(walkMinutes(0.01)).toBe(1);
  });
});

describe("durations", () => {
  it("formats presets", () => {
    expect([30, 60, 90, 120, 180, 240].map(formatDuration)).toEqual(["30 min", "1 h", "1 h 30 min", "2 h", "3 h", "Half day"]);
    expect(formatHours(450)).toBe("7.5 h");
  });
  it("has category defaults", () => {
    expect(defaultVisitMinutes("museum")).toBe(120);
    expect(defaultVisitMinutes("cafe")).toBe(45);
    expect(defaultVisitMinutes("stay")).toBeNull();
  });
  it("totals a day's planned minutes from lengths or start and end", () => {
    expect(plannedMinutes([{ duration_minutes: 60 }, { start_time: "10:00", end_time: "11:30" }, { start_time: "12:00" }, { end_time: "09:00", start_time: "10:00" }])).toBe(150);
  });
});
