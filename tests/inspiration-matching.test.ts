import { describe, expect, it } from "vitest";
import { extractionSchema, findDuplicate, matchTripCity, pickLocation, tidyExtracted, uniquePlaces, type TripCity } from "@/lib/inspiration/matching";
import { detectSource, embedUrl, firstUrl, youtubeId } from "@/lib/inspiration/model";

const places = [
  { id: "p1", name: "Red Square", lat: 55.7539, lng: 37.6208, cityName: "Moscow" },
  { id: "p2", name: "Kazan Kremlin", lat: 55.7987, lng: 49.1064, cityName: "Kazan" },
];

describe("duplicates", () => {
  it("links Red Square to the place I already have", () => {
    expect(findDuplicate({ name: "Red Square", lat: 55.7541, lng: 37.6199, cityName: "Moscow" }, places)?.id).toBe("p1");
    // Without coordinates: the same name in the same city.
    expect(findDuplicate({ name: "Red Square", lat: null, lng: null, cityName: "Moscow" }, places)?.id).toBe("p1");
  });

  it("doesn't link a different place far away", () => {
    expect(findDuplicate({ name: "Bolshoi Theatre", lat: 55.7601, lng: 37.6186, cityName: "Moscow" }, places)).toBeNull();
    expect(findDuplicate({ name: "Red Square", lat: 48.1, lng: 11.5, cityName: "Munich" }, places)).toBeNull();
  });
});

describe("trip cities", () => {
  const cities: TripCity[] = [
    { id: "old", name: "Moscow", countryCode: "RU", tripId: "t0", lat: null, lng: null, arrive: "2024-05-01" },
    { id: "moscow", name: "Moscow", countryCode: "RU", tripId: "t1", lat: null, lng: null, arrive: "2027-02-18" },
    { id: "kazan", name: "Kazan", countryCode: "RU", tripId: "t1", lat: null, lng: null, arrive: "2027-02-22" },
  ];
  it("prefers the item's trip, then an upcoming trip", () => {
    expect(matchTripCity("Moscow", "RU", cities, { today: "2026-12-11" })?.id).toBe("moscow");
    expect(matchTripCity("Moscow", "RU", cities, { tripId: "t0", today: "2026-12-11" })?.id).toBe("old");
    expect(matchTripCity("Kazan", "ru", cities, { today: "2026-12-11" })?.id).toBe("kazan");
  });
  it("says not in a trip when no city matches", () => {
    expect(matchTripCity("Sochi", "RU", cities, { today: "2026-12-11" })).toBeNull();
    expect(matchTripCity("Moscow", "US", cities, { today: "2026-12-11" })).toBeNull();
  });
});

describe("geocoding", () => {
  const center = { lat: 55.75, lng: 37.62 };
  it("takes the clear match near the city", () => {
    expect(pickLocation("GUM", [{ name: "GUM", lat: 55.7547, lng: 37.6215 } as never], center)?.name).toBe("GUM");
  });
  it("flags an ambiguous name as Needs location", () => {
    const two = [{ name: "Central Market", lat: 55.76, lng: 37.62 }, { name: "Central Market", lat: 55.6, lng: 37.75 }] as never[];
    expect(pickLocation("Central Market", two, center)).toBeNull();
    expect(pickLocation("GUM", [{ name: "GUM", lat: 48.1, lng: 11.5 } as never], center)).toBeNull();
  });
});

describe("the model's answer", () => {
  it("is validated and tidied", () => {
    const bad = extractionSchema.safeParse({ places: [{ name: "X", category: "spaceport", city: null, country: null, why: "", confidence: 2, quote: null }] });
    expect(bad.success).toBe(false);
    const p = tidyExtracted({ name: "Red Square", category: "sight", city: "Moscow", country: "ru", why: "a".repeat(200), confidence: 0.876, quote: Array(20).fill("word").join(" ") });
    expect(p.why.length).toBe(140);
    expect(p.quote!.split(" ")).toHaveLength(15);
    expect(p.country).toBe("RU");
    expect(p.confidence).toBe(0.88);
    expect(uniquePlaces([p, { ...p, name: "Red square" }])).toHaveLength(1);
  });
});

describe("links", () => {
  it("knows the sources and embeds only after a click", () => {
    expect(detectSource("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(embedUrl("youtube", { embedId: "dQw4w9WgXcQ" })).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(detectSource("https://www.instagram.com/p/abc/")).toBe("instagram");
    expect(firstUrl("Look at this! https://vm.tiktok.com/abc/ wow")).toBe("https://vm.tiktok.com/abc/");
  });
});
