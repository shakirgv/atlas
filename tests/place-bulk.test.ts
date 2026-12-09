import { describe, expect, it } from "vitest";
import { categoryCounts, chipCategories, DEFAULT_PLACE_FILTERS, dayFitsPlace, daysForPlace, pageOf, selectionRange, splitForDay, toggleId } from "@/lib/place-list";
import { PLACE_CATEGORIES } from "@/lib/types";

const cities = [
  { id: "moscow", trip_country_id: "ru" },
  { id: "kazan", trip_country_id: "ru" },
  { id: "tokyo", trip_country_id: "jp" },
];
const ctx = { cities, scheduled: new Set<string>() };
const place = (id: string, category: string, city = "moscow", status = "want") => ({ id, name: id, address: null, city_id: city, city_name: city, category, status, lat: null, lng: null, cover_path: null });

describe("category chips", () => {
  const places = [place("a", "food"), place("b", "food"), place("c", "sight"), place("d", "cafe", "kazan"), place("e", "stay", "tokyo")];
  it("counts every category in the current scope", () => {
    const counts = categoryCounts(places, { ...DEFAULT_PLACE_FILTERS, country: "ru" }, ctx);
    expect(counts.food).toBe(2);
    expect(counts.sight).toBe(1);
    expect(counts.cafe).toBe(1);
    expect(counts.stay).toBe(0);
    expect(counts.museum).toBe(0);
  });
  it("counts what the chip would show: other filters apply, the chosen category does not", () => {
    const counts = categoryCounts(places, { ...DEFAULT_PLACE_FILTERS, category: "food", city: "moscow" }, ctx);
    expect(counts.sight).toBe(1);
    expect(counts.cafe).toBe(0);
  });
  it("always lists every category in the one order, hiding only empty Stay and Transport", () => {
    const counts = categoryCounts(places, { ...DEFAULT_PLACE_FILTERS, country: "ru" }, ctx);
    const chips = chipCategories(counts, "all");
    expect(chips).toEqual(PLACE_CATEGORIES.filter((c) => c !== "stay" && c !== "transport"));
    expect(chips.slice(0, 3)).toEqual(["sight", "museum", "food"]);
    expect(chipCategories(categoryCounts(places, DEFAULT_PLACE_FILTERS, ctx), "all")).toContain("stay");
    expect(chipCategories(counts, "transport")).toContain("transport");
  });
});

describe("selection", () => {
  const order = ["a", "b", "c", "d", "e"];
  it("takes the range between the anchor and the target in either direction", () => {
    expect(selectionRange(order, "b", "d")).toEqual(["b", "c", "d"]);
    expect(selectionRange(order, "d", "b")).toEqual(["b", "c", "d"]);
    expect(selectionRange(order, null, "c")).toEqual(["c"]);
    expect(selectionRange(order, "a", "zz")).toEqual([]);
  });
  it("toggles one id without touching the set it was given", () => {
    const s = new Set(["a"]);
    expect([...toggleId(s, "b")]).toEqual(["a", "b"]);
    expect([...toggleId(s, "a")]).toEqual([]);
    expect([...s]).toEqual(["a"]);
  });
});

describe("Add to day for several places", () => {
  const days = [
    { id: "d1", trip_country_id: "ru", city_id: "moscow" },
    { id: "d2", trip_country_id: "ru", city_id: "kazan" },
    { id: "d3", trip_country_id: "jp", city_id: null },
    { id: "d4", trip_country_id: "ru", city_id: null },
  ];
  it("offers only days in the place's city", () => {
    expect(daysForPlace(days, { id: "p", city_id: "moscow" }, cities).map((d) => d.id)).toEqual(["d1"]);
    // Tokyo is the only city of Japan, so a day without a city is its day.
    expect(daysForPlace(days, { id: "p", city_id: "tokyo" }, cities).map((d) => d.id)).toEqual(["d3"]);
  });
  it("never puts a day with no city in a country with several", () => {
    expect(dayFitsPlace(days[3]!, { id: "p", city_id: "moscow" }, cities)).toBe(false);
  });
  it("skips places from other cities", () => {
    const { fit, skipped } = splitForDay([{ id: "a", city_id: "moscow" }, { id: "b", city_id: "kazan" }, { id: "c", city_id: "moscow" }], days[0]!, cities);
    expect(fit.map((p) => p.id)).toEqual(["a", "c"]);
    expect(skipped.map((p) => p.id)).toEqual(["b"]);
  });
});

it("pages long groups", () => {
  const list = Array.from({ length: 130 }, (_, i) => i);
  expect(pageOf(list, 60)).toEqual({ items: list.slice(0, 60), left: 70 });
  expect(pageOf(list, 180).left).toBe(0);
});
