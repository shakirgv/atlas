import { describe, expect, it } from "vitest";
import { BADGES, badgeFacts, badgeStates } from "@/lib/badges";
import {
  cityOnDate,
  dishKey,
  filterDishes,
  findDishDuplicate,
  foodStats,
  groupByCountry,
  NO_FILTERS,
  sameDishName,
  sortDishes,
  splitDuplicates,
  statsDishesOf,
  tidyAiDish,
  type DishRow,
  type StatsDish,
} from "@/lib/food";
import { computeStory, foodSlide } from "@/lib/recap";
import { recapFixture } from "@/lib/recap-fixture";
import { buildModel, statsYears, type StatsInput } from "@/lib/stats";

let n = 0;
function dish(p: Partial<DishRow> & Pick<DishRow, "name" | "country_code">): DishRow {
  n++;
  return {
    id: `d${n}`,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    local_name: null,
    transliteration: null,
    category: "main",
    description: null,
    flags: [],
    status: "to_try",
    tried_on: null,
    city_id: null,
    city_name: null,
    place_id: null,
    trip_id: null,
    rating: null,
    price: null,
    currency: null,
    notes: null,
    source: "manual",
    ...p,
  };
}

describe("dish duplicates: fuzzy name within the same country", () => {
  it("folds spelling variants of one dish to the same key", () => {
    expect(dishKey("Pelmeni")).toBe(dishKey("pelmeny"));
    expect(dishKey("Shashlik")).toBe(dishKey("Shashlyk"));
    expect(dishKey("Crème Brûlée")).toBe(dishKey("creme brulee"));
    expect(dishKey("Khachapuri")).toBe(dishKey("Hachapuri"));
  });

  it("matches close spellings but not different dishes", () => {
    expect(sameDishName("Borscht", "Borsch")).toBe(true);
    expect(sameDishName("Borshch", "borscht")).toBe(true);
    expect(sameDishName("Beef Stroganoff", "beef stroganov")).toBe(true);
    expect(sameDishName("Blini", "Pelmeni")).toBe(false);
    expect(sameDishName("Kvass", "Kasha")).toBe(false);
    expect(sameDishName("Pho", "Pho bo")).toBe(false);
    expect(sameDishName("", "Borscht")).toBe(false);
  });

  const list = [
    dish({ name: "Borscht", country_code: "RU", local_name: "Борщ", transliteration: "borshch" }),
    dish({ name: "Pelmeni", country_code: "RU" }),
    dish({ name: "Baklava", country_code: "TR" }),
  ];

  it("finds the dish already on the list in the same country", () => {
    expect(findDishDuplicate({ name: "borsch", country_code: "RU" }, list)?.name).toBe("Borscht");
    expect(findDishDuplicate({ name: "PELMENY", country_code: "ru" }, list)?.name).toBe("Pelmeni");
  });

  it("matches a local name or transliteration against the other's names", () => {
    expect(findDishDuplicate({ name: "Beet soup", local_name: "борщ", country_code: "RU" }, list)?.name).toBe("Borscht");
    expect(findDishDuplicate({ name: "Borshch", country_code: "RU" }, list)?.name).toBe("Borscht");
  });

  it("never matches a dish of another country", () => {
    expect(findDishDuplicate({ name: "Borscht", country_code: "UA" }, list)).toBeNull();
    expect(findDishDuplicate({ name: "Baklava", country_code: "GR" }, list)).toBeNull();
    expect(findDishDuplicate({ name: "Baklava", country_code: "TR" }, list)?.name).toBe("Baklava");
  });

  it("skips the dish being edited", () => {
    const borscht = list[0]!;
    expect(findDishDuplicate({ name: "Borscht", country_code: "RU" }, list, borscht.id)).toBeNull();
  });

  it("splits AI drafts into new ones and those already on the list, or repeated in the drafts", () => {
    const drafts = [
      { name: "Borsch", country_code: "RU" },
      { name: "Blini", country_code: "RU" },
      { name: "Bliny", country_code: "RU" },
      { name: "Kvass", country_code: "RU" },
    ];
    const { fresh, duplicates } = splitDuplicates(drafts, list);
    expect(fresh.map((d) => d.name)).toEqual(["Blini", "Kvass"]);
    expect(duplicates).toEqual([
      { draft: drafts[0], of: "Borscht" },
      { draft: drafts[2], of: "Blini" },
    ]);
  });
});

describe("filters, groups and numbers", () => {
  const rows = [
    dish({ name: "Borscht", country_code: "RU", category: "soup", status: "tried", tried_on: "2026-03-02", rating: 5 }),
    dish({ name: "Shawarma", country_code: "RU", category: "street_food", status: "tried", tried_on: "2025-07-01", rating: 3 }),
    dish({ name: "Blini", country_code: "RU", category: "breakfast" }),
    dish({ name: "Simit", country_code: "TR", category: "street_food", status: "tried", tried_on: "2026-05-10", rating: 4 }),
    dish({ name: "Ayran", country_code: "TR", category: "drink" }),
  ];

  it("filters by country, category, status, rating and name", () => {
    expect(filterDishes(rows, { ...NO_FILTERS, country: "TR" }).map((d) => d.name)).toEqual(["Simit", "Ayran"]);
    expect(filterDishes(rows, { ...NO_FILTERS, category: "street_food" }).map((d) => d.name)).toEqual(["Shawarma", "Simit"]);
    expect(filterDishes(rows, { ...NO_FILTERS, status: "to_try" }).map((d) => d.name)).toEqual(["Blini", "Ayran"]);
    expect(filterDishes(rows, { ...NO_FILTERS, minRating: 4 }).map((d) => d.name)).toEqual(["Borscht", "Simit"]);
    expect(filterDishes(rows, { ...NO_FILTERS, query: "bor" }).map((d) => d.name)).toEqual(["Borscht"]);
  });

  it("groups by country with tried / total, and lists To try first", () => {
    const groups = groupByCountry(rows, (c) => c);
    expect(groups.map((g) => [g.code, g.tried, g.total])).toEqual([
      ["RU", 2, 3],
      ["TR", 1, 2],
    ]);
    expect(groups[0]!.dishes.map((d) => d.name)).toEqual(["Blini", "Borscht", "Shawarma"]);
    expect(sortDishes(rows)[0]!.status).toBe("to_try");
  });

  it("counts dishes tried, cuisines, favorites and street food, by the year tried", () => {
    const all = foodStats(statsDishesOf(rows));
    expect(all).toMatchObject({ tried: 3, toTry: 2, cuisines: ["RU", "TR"], streetFood: 2 });
    expect(all.favorites.map((d) => d.name)).toEqual(["Borscht"]);
    const y2025 = foodStats(statsDishesOf(rows), 2025);
    expect(y2025).toMatchObject({ tried: 1, cuisines: ["RU"], streetFood: 1 });
  });

  it("tidies an AI dish: no local name that repeats the English one, vegan implies vegetarian", () => {
    expect(tidyAiDish({ name: " Kvass ", local_name: "Kvass", transliteration: "kvas", category: "drink", description: " ", flags: ["vegan", "vegan"] })).toEqual({
      name: "Kvass",
      local_name: null,
      transliteration: null,
      category: "drink",
      description: null,
      flags: ["vegetarian", "vegan"],
    });
  });
});

describe("the Tried it sheet's city from the date", () => {
  const trips = [
    { id: "t1", start_date: "2026-03-01", end_date: "2026-03-10" },
    { id: "t2", start_date: "2026-06-01", end_date: "2026-06-05" },
  ];
  const countries = [
    { id: "c1", trip_id: "t1", arrive_date: "2026-03-01", depart_date: "2026-03-10" },
    { id: "c2", trip_id: "t2", arrive_date: "2026-06-01", depart_date: "2026-06-05" },
  ];
  const cities = [
    { id: "moscow", trip_country_id: "c1", arrive_date: "2026-03-01", depart_date: "2026-03-05", country_code: "RU" },
    { id: "spb", trip_country_id: "c1", arrive_date: "2026-03-05", depart_date: "2026-03-10", country_code: "RU" },
    { id: "rome", trip_country_id: "c2", arrive_date: "2026-06-01", depart_date: "2026-06-05", country_code: "IT" },
  ];
  it("picks the city of that day, the arrival city on a travel day", () => {
    expect(cityOnDate("2026-03-03", trips, countries, cities)).toEqual({ cityId: "moscow", tripId: "t1" });
    expect(cityOnDate("2026-03-05", trips, countries, cities)).toEqual({ cityId: "spb", tripId: "t1" });
    expect(cityOnDate("2026-06-02", trips, countries, cities)).toEqual({ cityId: "rome", tripId: "t2" });
    expect(cityOnDate("2026-04-01", trips, countries, cities)).toBeNull();
  });
  it("prefers a city of the dish's country", () => {
    expect(cityOnDate("2026-03-05", trips, countries, cities, "RU")?.cityId).toBe("spb");
    expect(cityOnDate("2026-03-05", trips, countries, cities, "IT")?.cityId).toBe("spb");
  });
});

describe("food badges", () => {
  const base = (food: StatsDish[]): StatsInput => ({ today: "2026-12-11", currency: "AZN", home: { name: "Baku", lat: 40.4, lng: 49.87 }, trips: [], stays: [], cities: [], places: [], expenses: [], legs: [], food });
  const tried = (i: number, code: string, category: StatsDish["category"], date: string): StatsDish => ({ id: `x${i}`, name: `Dish ${i}`, code, category, status: "tried", date, rating: null });

  it("counts tried dishes, cuisines and street food, dated by the day tried", () => {
    const food = [
      ...Array.from({ length: 10 }, (_, i) => tried(i, ["RU", "TR", "IT", "JP", "GE"][i % 5]!, "street_food", `2026-0${(i % 9) + 1}-10`)),
      { id: "todo", name: "Blini", code: "RU", category: "breakfast" as const, status: "to_try" as const, date: null, rating: null },
    ];
    const m = buildModel(base(food));
    const f = badgeFacts(m, new Set(), "2026-12-11");
    expect(f).toMatchObject({ dishes: 10, cuisines: 5, streetFood: 10 });
    const states = badgeStates(m, "all");
    const taster = states.find((b) => b.def.id === "dishes")!;
    expect(taster.tier).toBe(1);
    expect(taster.next).toBe(50);
    // The tenth dish (the latest date) earns it, not today.
    expect(taster.earned).toBe("2026-09-10");
    expect(states.find((b) => b.def.id === "street-food-10")!.earned).toBe("2026-09-10");
    // Dish 9 (Georgia) is dated January, so the fifth cuisine (Japan) arrives in April.
    expect(states.find((b) => b.def.id === "cuisines-5")!.earned).toBe("2026-04-10");
    expect(BADGES.filter((b) => b.category === "Food").map((b) => b.id)).toEqual(["dishes", "cuisines-5", "street-food-10"]);
    // A year before any dish: nothing yet.
    expect(badgeStates(m, 2025).find((b) => b.def.id === "dishes")!.tier).toBe(0);
    expect(statsYears(m)).toContain(2026);
  });
});

describe("the recap's Food slide", () => {
  const food: StatsDish[] = [
    { id: "a", name: "Borscht", code: "RU", category: "soup", status: "tried", date: "2027-03-02", rating: 5 },
    { id: "b", name: "Simit", code: "TR", category: "street_food", status: "tried", date: "2027-04-10", rating: 4 },
    { id: "c", name: "Blini", code: "RU", category: "breakfast", status: "to_try", date: null, rating: null },
    { id: "d", name: "Pizza", code: "IT", category: "main", status: "tried", date: "2025-06-01", rating: 5 },
  ];

  it("counts the year's dishes and cuisines and uses only dish photos", () => {
    const slide = foodSlide(
      food.filter((d) => d.status === "tried" && d.date?.startsWith("2027")),
      [
        { id: "p1", dishId: "b", url: "https://x/simit.webp", thumbUrl: null },
        { id: "p2", dishId: "a", url: "https://x/borscht.webp", thumbUrl: "https://x/borscht_t.webp" },
        { id: "p3", dishId: "a", url: "https://x/borscht2.webp", thumbUrl: null },
      ],
    );
    expect(slide).toMatchObject({ key: "food", count: 2, cuisines: ["RU", "TR"], favorites: ["Borscht"] });
    // Best rated first, one photo per dish.
    expect(slide.photos.map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(slide.photos[0]!.caption).toBe("Borscht");
  });

  it("is in the story when the year has tried dishes, and can be turned off", () => {
    // 2027 is a travelled year in the fixture.
    const input = recapFixture("2027-04-20");
    const withFood = { ...input, stats: { ...input.stats, food }, dishPhotos: [] };
    expect(computeStory(withFood, 2027).slides.map((s) => s.key)).toContain("food");
    const off = { ...withFood, prefs: { ...withFood.prefs, includeFood: false } };
    expect(computeStory(off, 2027).slides.map((s) => s.key)).not.toContain("food");
    expect(computeStory(input, 2027).slides.map((s) => s.key)).not.toContain("food");
  });
});
