import { describe, expect, it } from "vitest";
import { computeStory, defaultRecapYear, excerpt, onThisDay, recapEntry, recapPhotos, recapYears, shareFacts, videoSlideSeconds, yearsAgoIfAnniversary, type RecapSlide } from "@/lib/recap";
import { recapFixture } from "@/lib/recap-fixture";

const keys = (slides: RecapSlide[]) => slides.map((s) => s.key);
const slide = <K extends RecapSlide["key"]>(slides: RecapSlide[], key: K) => slides.find((s): s is Extract<RecapSlide, { key: K }> => s.key === key);

describe("recap years", () => {
  it("with nothing travelled, 2026 is a planning year and EXIF, covers and dreams make no year", () => {
    const input = recapFixture("2026-12-10");
    const years = recapYears(input);
    expect(years).toEqual([{ year: 2026, kind: "planning" }]);
    for (const y of [2005, 2007, 2010, 2014, 2017, 2018]) expect(years.some((x) => x.year === y)).toBe(false);
    expect(defaultRecapYear(years, "2026-12-10")).toBe(2026);
  });

  it("a completed trip makes its year travelled, newest first; a trip across New Year counts in both years", () => {
    const input = recapFixture("2027-04-20");
    input.stats.trips.push({ id: "ny", title: "New Year", status: "planning", start: "2026-12-30", end: "2027-01-02", travellers: 2, budget: null });
    input.stats.stays.push({ id: "s-ny", tripId: "ny", code: "GE", arrive: "2026-12-30", depart: "2027-01-02" });
    input.trips.push({ id: "ny", createdAt: "2026-11-01T00:00:00Z", coverUrl: null });
    const years = recapYears(input);
    expect(years).toEqual([
      { year: 2027, kind: "travelled" },
      { year: 2026, kind: "travelled" },
    ]);
    expect(defaultRecapYear(years, "2027-04-20")).toBe(2027);
  });

  it("future years never get a story", () => {
    const input = recapFixture("2026-05-01");
    expect(recapYears(input).map((y) => y.year)).toEqual([2026]);
  });

  it("the dashboard offers the seasonal year from December to January", () => {
    const years = [{ year: 2026, kind: "planning" as const }];
    expect(recapEntry("2026-12-10", years)).toEqual({ year: 2026, kind: "planning", prominent: true });
    expect(recapEntry("2027-01-20", years)).toEqual({ year: 2026, kind: "planning", prominent: true });
    expect(recapEntry("2027-05-01", years)).toEqual({ year: 2026, kind: "planning", prominent: false });
    expect(recapEntry("2027-05-01", [])).toBeNull();
  });
});

describe("recap photos", () => {
  it("counts only my uploads, dated by memory or place visit, never covers, private or left-out memories", () => {
    const photos = recapPhotos(recapFixture("2027-04-20"));
    expect(photos.map((p) => p.id).sort()).toEqual(["ph-herm", "ph-snow", "ph-train"]);
    expect(photos.find((p) => p.id === "ph-snow")!.date).toBe("2027-01-05");
    expect(photos.find((p) => p.id === "ph-herm")!.date).toBe("2027-01-08");
    // The favourite memory's cover comes first.
    expect(photos[0]!.id).toBe("ph-snow");
  });

  it("uses the EXIF date only when I accepted it", () => {
    const input = recapFixture("2027-04-20");
    input.photos.find((p) => p.id === "ph-train")!.useOwnDate = true;
    expect(recapPhotos(input).find((p) => p.id === "ph-train")!.date).toBe("2010-03-03");
  });
});

describe("planning story", () => {
  const story = computeStory(recapFixture("2026-12-10"), 2026);

  it("is made of planned trips, with no provider images", () => {
    expect(story.kind).toBe("planning");
    expect(keys(story.slides)).toEqual(["planCover", "tripsPlanned", "map", "plannedNumbers", "prep", "countdown", "planOutro"]);
    expect(slide(story.slides, "planCover")!.photos).toEqual([]);
    expect(slide(story.slides, "tripsPlanned")!.trips.map((t) => t.title)).toEqual(["Winter Russia", "Kazakhstan"]);
    expect(slide(story.slides, "map")!.dashed).toBe(true);
    expect(slide(story.slides, "plannedNumbers")).toMatchObject({ countries: 2, cities: 3, places: 5 });
    expect(slide(story.slides, "prep")).toMatchObject({ bookings: 4, packingPct: 60, docsReady: 1, docs: 2 });
    expect(slide(story.slides, "countdown")).toMatchObject({ title: "Winter Russia", daysToGo: 24 });
    expect(slide(story.slides, "planOutro")!.nextYear).toBe(2027);
    expect(JSON.stringify(story)).not.toMatch(/wiki|unsplash/);
  });

  it("adds the dream map only when the setting is on", () => {
    expect(keys(computeStory(recapFixture("2026-12-10", { includeDreams: true }), 2026).slides)).toContain("someday");
  });
});

describe("travelled story", () => {
  const input = recapFixture("2027-04-20");
  const story = computeStory(input, 2027);
  const s = story.slides;

  it("has the full order and skips slides without data", () => {
    expect(keys(s)).toEqual(["cover", "numbers", "map", "flags", "distance", "months", "topCity", "places", "firsts", "extremes", "memory", "moods", "photos", "badges", "outro"]);
    // Money is off by default; nothing upcoming after Kazakhstan.
    expect(keys(s)).not.toContain("money");
    expect(keys(s)).not.toContain("next");
  });

  it("uses completed numbers only", () => {
    expect(slide(s, "numbers")).toEqual({ key: "numbers", countries: 2, cities: 3, days: 23 });
    expect(slide(s, "flags")!.newCount).toBe(2);
    expect(slide(s, "distance")).toMatchObject({ km: 7200, flights: 3, trains: 1 });
    expect(slide(s, "months")!.busiest).toBe(0);
    expect(slide(s, "topCity")).toMatchObject({ name: "Almaty", days: 11 });
  });

  it("finds firsts, extremes and the favourite memory without private data", () => {
    expect(slide(s, "firsts")!.items.map((i) => i.kind)).toEqual(["firstTrip", "country", "country", "winter", "train"]);
    expect(slide(s, "extremes")!.coldest).toEqual({ tmin: -19, city: "Moscow", date: "2027-01-05", measured: true });
    expect(slide(s, "extremes")!.north!.city).toBe("Saint Petersburg");
    const memory = slide(s, "memory")!;
    expect(memory.id).toBe("m-snow");
    expect(memory.excerpt.length).toBeLessThanOrEqual(161);
    expect(memory.photo!.id).toBe("ph-snow");
    expect(slide(s, "moods")!.moods[0]).toMatchObject({ mood: "😊", count: 2 });
    expect(JSON.stringify(story)).not.toMatch(/secret|Left out|"tmin":-30/);
  });

  it("lists my photos and favourite places", () => {
    expect(slide(s, "photos")).toMatchObject({ total: 3, more: 0 });
    expect(slide(s, "places")!.favorites.map((f) => f.name)).toEqual(["Red Square", "Hermitage", "Tretyakov Gallery"]);
    expect(slide(s, "badges")!.badges.length).toBeGreaterThan(0);
  });

  it("adds money only when turned on, and shares it only when asked", () => {
    const withMoney = computeStory(recapFixture("2027-04-20", { includeMoney: true }), 2027);
    expect(slide(withMoney.slides, "money")).toMatchObject({ total: 1200, city: { name: "Moscow", amount: 900 }, category: { category: "accommodation" } });
    expect(shareFacts(withMoney, false).money).toBeNull();
    expect(shareFacts(withMoney, true).money).toMatchObject({ total: 1200 });
    expect(shareFacts(story, true).money).toBeNull();
  });

  it("shows the next trip in a recent year", () => {
    const early = computeStory(recapFixture("2027-02-01"), 2027);
    expect(slide(early.slides, "next")).toMatchObject({ title: "Kazakhstan", daysToGo: 47 });
  });

  it("a thin year gets a short story", () => {
    const thin = recapFixture("2027-04-20");
    thin.memories = [];
    thin.photos = [];
    thin.places = [];
    thin.stats.places = [];
    thin.stats.legs = [];
    const short = keys(computeStory(thin, 2027).slides);
    expect(short).not.toContain("photos");
    expect(short).not.toContain("memory");
    expect(short).not.toContain("distance");
    expect(short[0]).toBe("cover");
    expect(short.at(-1)).toBe("outro");
  });

  it("a year without a story has no slides", () => {
    expect(computeStory(input, 2014).slides).toEqual([]);
  });
});

describe("helpers", () => {
  it("cuts excerpts at a word and strips markdown", () => {
    expect(excerpt("**Hello** [world](https://x.y)")).toBe("Hello world");
    const long = excerpt("word ".repeat(80));
    expect(long.length).toBeLessThanOrEqual(161);
    expect(long.endsWith("…")).toBe(true);
  });

  it("fits a video into 60 seconds", () => {
    const secs = videoSlideSeconds(["cover", "numbers", "map", "flags", "distance", "months", "topCity", "places", "firsts", "extremes", "memory", "moods", "photos", "badges", "next", "outro"]);
    expect(secs.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(60.01);
  });
});

describe("on this day", () => {
  it("matches the same day in an earlier year, within a day", () => {
    expect(yearsAgoIfAnniversary("2025-06-15", "2026-06-15")).toBe(1);
    expect(yearsAgoIfAnniversary("2024-06-16", "2026-06-15")).toBe(2);
    expect(yearsAgoIfAnniversary("2026-06-15", "2026-06-15")).toBeNull();
    expect(yearsAgoIfAnniversary("2024-12-31", "2026-01-01")).toBe(1);
  });

  it("lets a memory stand for its photos", () => {
    const items = onThisDay(
      [{ id: "m", date: "2025-06-15", title: "Rome", body: null, place: "Rome", thumbUrl: null }],
      [
        { id: "p1", date: "2025-06-15", caption: null, place: null, thumbUrl: null, url: null, memoryId: "m" },
        { id: "p2", date: "2024-06-14", caption: "Old", place: null, thumbUrl: null, url: null, memoryId: null },
      ],
      "2026-06-15",
    );
    expect(items.map((i) => i.id)).toEqual(["m", "p2"]);
  });
});
