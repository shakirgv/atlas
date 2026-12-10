import { describe, expect, it } from "vitest";
import { autofillFromPhotos, autoMemoryType, coverFirst, isDraft, memoryConflicts, memoryTypeOf, moodLabel, photoLabelValues, photoSuggestion } from "@/lib/memory-checks";
import { clearFilters, filterMemories, hasFilters, NO_FILTERS, parseFilters, writeFilters } from "@/lib/memory-filters";
import { localClock, pickPromptDay, promptBody, promptTitle, type PromptDay } from "@/lib/memory-prompt";
import { photoFrame, weatherOf, weatherText } from "@/lib/memory-view";
import { maxVideoPhotos, pickVideoSlides } from "@/lib/memory-video";
import { journalPhotos, parseJournalOptions } from "@/lib/journal";
import { routePoints, routeProjection } from "@/lib/route-map";

// Russia Winter 2027: St. Petersburg (Day 10–12), Kazan (Day 13–14).
const cities = [
  { id: "spb", name: "Saint Petersburg", trip_country_id: "ru", arrive_date: "2027-01-10", depart_date: "2027-01-13", lat: 59.94, lng: 30.31 },
  { id: "kzn", name: "Kazan", trip_country_id: "ru", arrive_date: "2027-01-13", depart_date: "2027-01-15", lat: 55.79, lng: 49.12 },
  { id: "msk", name: "Moscow", trip_country_id: "ru", arrive_date: "2027-01-01", depart_date: "2027-01-09", lat: 55.75, lng: 37.62 },
];
const days = [
  { id: "d12", trip_country_id: "ru", day_number: 12, date: "2027-01-12", city_id: "spb" },
  { id: "d13", trip_country_id: "ru", day_number: 13, date: "2027-01-14", city_id: "kzn" },
  { id: "d14", trip_country_id: "ru", day_number: 14, date: "2027-01-15", city_id: "kzn" },
];
const places = [
  { id: "hermitage", name: "Hermitage", city_id: "spb", lat: 59.9398, lng: 30.3146 },
  { id: "kremlin-kzn", name: "Kazan Kremlin", city_id: "kzn", lat: 55.7999, lng: 49.1063 },
];
const ctx = { days, cities, places };
const memory = (over: Partial<Parameters<typeof memoryConflicts>[0]> = {}) => ({ id: "m", date: "2027-01-14", trip_country_id: "ru", city_id: "kzn", place_id: null, itinerary_day_id: "d13", ...over });

describe("memory conflicts", () => {
  it("flags Day 13 in Kazan with the city set to Saint Petersburg, with both fixes", () => {
    const [c] = memoryConflicts(memory({ city_id: "spb", place_id: "hermitage" }), ctx);
    expect(c?.message).toBe("Day 13 is in Kazan, but the city is Saint Petersburg");
    expect(c?.fixes.map((f) => f.label)).toEqual(["Use Kazan", "Change day"]);
    expect(c?.fixes[0]).toMatchObject({ patch: { city_id: "kzn", trip_country_id: "ru" } });
  });
  it("offers the matching day when there is one", () => {
    const [c] = memoryConflicts(memory({ city_id: "spb", date: "2027-01-12" }), ctx).filter((x) => x.kind === "day-city");
    expect(c?.fixes[1]).toEqual({ label: "Change to Day 12", patch: { itinerary_day_id: "d12" } });
  });
  it("is quiet when everything agrees, and on a travel day for either city", () => {
    expect(memoryConflicts(memory(), ctx)).toEqual([]);
    const travel = { ...ctx, days: [...days, { id: "d-t", trip_country_id: "ru", day_number: 12, date: "2027-01-13", city_id: "kzn" }] };
    expect(memoryConflicts(memory({ date: "2027-01-13", city_id: "spb", itinerary_day_id: "d-t" }), travel)).toEqual([]);
  });
  it("flags a place in another city and a day on another date", () => {
    const list = memoryConflicts(memory({ place_id: "hermitage", date: "2027-01-15" }), ctx);
    expect(list.map((c) => c.kind)).toEqual(["place-city", "day-date"]);
    expect(list[0]!.message).toBe("Hermitage is in Saint Petersburg, but the city is Kazan");
    expect(list[1]!.fixes[1]).toMatchObject({ label: "Change to Day 14" });
  });
});

describe("memory type and moods", () => {
  it("follows the trip dates unless chosen", () => {
    expect(autoMemoryType("2026-12-20", "2027-01-01", "2027-01-15")).toBe("before");
    expect(autoMemoryType("2027-01-05", "2027-01-01", "2027-01-15")).toBe("during");
    expect(autoMemoryType("2027-02-01", "2027-01-01", "2027-01-15")).toBe("after");
    expect(memoryTypeOf({ date: "2027-01-05", memory_type: "after" }, "2027-01-01", "2027-01-15")).toBe("after");
    expect(memoryTypeOf({ date: "2027-01-05", memory_type: "nonsense" }, "2027-01-01", "2027-01-15")).toBe("during");
  });
  it("names every mood, keeping the emoji as the value", () => {
    expect(moodLabel("😊")).toBe("Happy");
    expect(moodLabel("🥾")).toBe("Adventurous");
    expect(moodLabel("🙃")).toBeNull();
  });
});

describe("EXIF suggestions", () => {
  const seychelles = { taken_at: "2017-07-28T14:02:00Z", lat: -4.68, lng: 55.49 };
  it("suggests a 2017 photo's date and place, without blocking anything", () => {
    const s = photoSuggestion(seychelles, { date: "2027-01-14" }, cities[1]);
    expect(s?.date).toBe("2017-07-28");
    expect(s?.point).toEqual({ lat: -4.68, lng: 55.49 });
  });
  it("stays quiet within a day and 50 km", () => {
    expect(photoSuggestion({ taken_at: "2027-01-15T09:00:00Z", lat: 55.8, lng: 49.1 }, { date: "2027-01-14" }, cities[1])).toBeNull();
    expect(photoSuggestion({ taken_at: null, lat: null, lng: null }, { date: "2027-01-14" }, cities[1])).toBeNull();
  });
  it("labels the gallery with the memory's values unless I chose the photo's", () => {
    const photo = { ...seychelles, use_own_date: false, use_own_place: false };
    expect(photoLabelValues(photo, { date: "2027-01-14" }, "Kazan")).toEqual({ date: "2027-01-14", place: "Kazan", exifDate: "2017-07-28", exifDiffers: true });
    expect(photoLabelValues({ ...photo, use_own_date: true, use_own_place: true }, { date: "2027-01-14" }, "Kazan", "Mahé, Seychelles")).toMatchObject({ date: "2017-07-28", place: "Mahé, Seychelles", exifDiffers: false });
  });
  it("autofills from the most common date, the nearest city and a place within 300 m", () => {
    const photos = [
      { taken_at: "2027-01-14T10:00:00Z", lat: 55.7998, lng: 49.1066 },
      { taken_at: "2027-01-14T12:00:00Z", lat: null, lng: null },
      { taken_at: "2027-01-13T12:00:00Z", lat: null, lng: null },
    ];
    const a = autofillFromPhotos(photos, cities, places);
    expect(a.date).toBe("2027-01-14");
    expect(a.place?.id).toBe("kremlin-kzn");
    expect(a.city?.id).toBe("kzn");
    expect(autofillFromPhotos([{ taken_at: null, lat: -4.68, lng: 55.49 }], cities, places)).toEqual({ date: null, city: null, place: null });
  });
  it("puts the cover first", () => {
    expect(coverFirst([{ id: "a" }, { id: "b" }, { id: "c" }], "c").map((p) => p.id)).toEqual(["c", "a", "b"]);
    expect(coverFirst([{ id: "a" }, { id: "b" }], null).map((p) => p.id)).toEqual(["a", "b"]);
  });
});

describe("card photo frame and weather", () => {
  it("fits ordinary photos and contains extreme shapes", () => {
    expect(photoFrame(4000, 3000)).toEqual({ ratio: "1.333", contain: false });
    expect(photoFrame(3000, 4000)).toEqual({ ratio: "0.8", contain: false });
    expect(photoFrame(1170, 2532).contain).toBe(true); // phone screenshot
    expect(photoFrame(8000, 2000).contain).toBe(true); // panorama
    expect(photoFrame(null, null)).toEqual({ ratio: "4 / 3", contain: false });
  });
  it("formats the stored snapshot and ignores a broken one", () => {
    const w = weatherOf({ code: 73, tmin: -12, tmax: -6, label: "Snow" });
    expect(w && weatherText(w)).toBe("−6° / −12° · Snow");
    expect(weatherOf({ code: "x" })).toBeNull();
  });
});

describe("filters", () => {
  const ms = [
    { id: "1", trip_id: "ru", date: "2027-01-14", title: "Title example", body: null, tags: [], trip_country_id: "ru", city_id: "kzn", place_id: null, mood: "😊", favorite: true },
    { id: "2", trip_id: "ru", date: "2026-12-20", title: "Title example 2", body: null, tags: [], trip_country_id: "ru", city_id: null, place_id: null, mood: "😴", favorite: false },
    { id: "3", trip_id: "jp", date: "2025-04-01", title: "Kyoto", body: null, tags: [], trip_country_id: null, city_id: null, place_id: null, mood: null, favorite: false },
  ];
  const fctx = { countries: [], cities: [], trips: [{ id: "ru", start: "2027-01-01", end: "2027-01-15" }, { id: "jp", start: null, end: null }] };
  const ids = (f: Partial<typeof NO_FILTERS>) => filterMemories(ms, { ...NO_FILTERS, ...f }, fctx).map((m) => m.id);
  it("filters by trip, moods, type and favourites", () => {
    expect(ids({ trip: "ru" })).toEqual(["1", "2"]);
    expect(ids({ mood: "😊,😴" })).toEqual(["1", "2"]);
    expect(ids({ type: "before" })).toEqual(["2"]);
    expect(ids({ fav: "1" })).toEqual(["1"]);
  });
  it("starts on the sidebar trip, and keeps it out of the URL", () => {
    expect(parseFilters({}, "a2f1c3e4-0000-4000-8000-000000000001").trip).toBe("a2f1c3e4-0000-4000-8000-000000000001");
    expect(parseFilters({ trip: "all" }, "a2f1c3e4-0000-4000-8000-000000000001").trip).toBe("");
    expect(parseFilters({ type: "later", fav: "yes" })).toMatchObject({ type: "", fav: "" });
    const url = writeFilters(new URL("https://atlas.test/memories"), { ...NO_FILTERS, trip: "" , fav: "1" }, "t1");
    expect(url.search).toBe("?fav=1&trip=all");
    expect(writeFilters(new URL("https://atlas.test/memories?trip=x"), clearFilters("t1"), "t1").search).toBe("");
    expect(hasFilters(clearFilters("t1"), "t1")).toBe(false);
  });
});

describe("daily prompt", () => {
  const day: PromptDay = { tripId: "ru", date: "2027-01-03", dayNumber: 3, dayId: "d3", countryId: "ru", cityId: "msk", cityName: "Moscow", tz: "Europe/Moscow", dayTitle: "Red Square & around", places: [{ name: "Red Square", done: true }, { name: "GUM", done: false }], hasMemory: false, skipped: false };
  it("appears from 19:00 in the city's time zone", () => {
    expect(pickPromptDay([day], new Date("2027-01-03T15:59:00Z"))).toBeNull(); // 18:59 in Moscow
    expect(pickPromptDay([day], new Date("2027-01-03T16:00:00Z"))).toBe(day); // 19:00
    expect(pickPromptDay([day], new Date("2027-01-03T21:30:00Z"))).toBeNull(); // 00:30 the next day
  });
  it("skips days with a memory or skipped, and honours the test override", () => {
    expect(pickPromptDay([{ ...day, hasMemory: true }], new Date("2027-01-03T17:00:00Z"))).toBeNull();
    expect(pickPromptDay([{ ...day, skipped: true }], new Date("2027-01-03T17:00:00Z"))).toBeNull();
    expect(pickPromptDay([day], new Date("2020-01-01T00:00:00Z"), { date: "2027-01-03", hour: 19 })).toBe(day);
  });
  it("words the card and the draft", () => {
    expect(promptTitle(day)).toBe("How was Day 3 · Moscow?");
    expect(promptBody(day)).toBe("- Red Square\n- GUM");
    expect(localClock(new Date("2027-01-03T16:00:00Z"), "Europe/Moscow")).toEqual({ date: "2027-01-03", hour: 19 });
    expect(localClock(new Date("2027-01-03T16:00:00Z"), "Not/AZone").date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("video, journal and route map", () => {
  it("caps the video at 60 s by picking photos evenly", () => {
    expect(maxVideoPhotos(4)).toBe(13);
    const picked = pickVideoSlides(Array.from({ length: 40 }, (_, i) => i), 4);
    expect(picked).toHaveLength(13);
    expect(picked[0]).toBe(0);
    expect(picked.at(-1)).toBe(39);
    expect(pickVideoSlides([1, 2, 3], 4)).toEqual([1, 2, 3]);
  });
  it("reads journal options and limits photos", () => {
    expect(parseJournalOptions({ photos: "covers", size: "A5" })).toEqual({ photos: "covers", size: "A5" });
    expect(parseJournalOptions({ photos: "x" })).toEqual({ photos: "all", size: "A4" });
    expect(journalPhotos([1, 2, 3, 4, 5], "all")).toEqual([1, 2, 3, 4]);
    expect(journalPhotos([1, 2], "covers")).toEqual([1]);
    expect(journalPhotos([1, 2], "none")).toEqual([]);
  });
  it("orders the route by arrival and fits it on the map", () => {
    const pts = routePoints([{ id: "ru", order_index: 0 }], cities.map((c, i) => ({ ...c, order_index: i })));
    expect(pts.map((p) => p.name)).toEqual(["Moscow", "Saint Petersburg", "Kazan"]);
    const proj = routeProjection(1000, 700, pts);
    for (const p of pts) {
      const [x, y] = proj([p.lng, p.lat])!;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1000);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(700);
    }
    expect(Number.isFinite(routeProjection(1000, 700, pts.slice(0, 1)).scale())).toBe(true);
  });
});

describe("drafts", () => {
  it("only a memory saved as a draft is one; older rows without the column are published", () => {
    expect(isDraft({ is_draft: true })).toBe(true);
    expect(isDraft({ is_draft: false })).toBe(false);
    expect(isDraft({})).toBe(false);
    expect(isDraft({ is_draft: null })).toBe(false);
  });
});
