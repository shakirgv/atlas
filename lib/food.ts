import { tr } from "@/lib/i18n";
/**
 * The Food log (/food), as one pure module: dish categories and dietary flags, duplicate matching, filters,
 * grouping and the numbers for Stats, badges and the recap. No database, no DOM, no clock: server, browser and
 * tests share it.
 */
import { CakeSlice, Cookie, Croissant, CupSoda, EggFried, Sandwich, Soup, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { z } from "zod";
import { nameSimilarity } from "@/lib/duplicates";
import { normalizeName } from "@/lib/normalize-name";
import { placeOnDate } from "@/lib/stay";
import { compareText } from "@/lib/format";

export const DISH_CATEGORIES = ["main", "street_food", "dessert", "drink", "snack", "breakfast", "soup", "bread_pastry"] as const;
export type DishCategory = (typeof DISH_CATEGORIES)[number];

export const DISH_CATEGORY_META: Record<DishCategory, { label: string; icon: LucideIcon }> = {
  main: { get label() { return tr("food.categories.main"); }, icon: UtensilsCrossed },
  street_food: { get label() { return tr("food.categories.street_food"); }, icon: Sandwich },
  dessert: { get label() { return tr("food.categories.dessert"); }, icon: CakeSlice },
  drink: { get label() { return tr("food.categories.drink"); }, icon: CupSoda },
  snack: { get label() { return tr("food.categories.snack"); }, icon: Cookie },
  breakfast: { get label() { return tr("food.categories.breakfast"); }, icon: EggFried },
  soup: { get label() { return tr("food.categories.soup"); }, icon: Soup },
  bread_pastry: { get label() { return tr("food.categories.bread_pastry"); }, icon: Croissant },
};

export const DISH_FLAGS = ["vegetarian", "vegan", "pork", "alcohol", "nuts", "spicy"] as const;
export type DishFlag = (typeof DISH_FLAGS)[number];
export const DISH_FLAG_LABELS: Record<DishFlag, string> = { get vegetarian() { return tr("food.flags.vegetarian"); }, get vegan() { return tr("food.flags.vegan"); }, get pork() { return tr("food.flags.pork"); }, get alcohol() { return tr("food.flags.alcohol"); }, get nuts() { return tr("food.flags.nuts"); }, get spicy() { return tr("food.flags.spicy"); } };

export const DISH_STATUSES = ["to_try", "tried"] as const;
export type DishStatus = (typeof DISH_STATUSES)[number];
export const DISH_STATUS_LABELS: Record<DishStatus, string> = { get to_try() { return tr("food.statuses.to_try"); }, get tried() { return tr("food.statuses.tried"); } };

export const DISH_SOURCES = ["manual", "ai"] as const;
export type DishSource = (typeof DISH_SOURCES)[number];

/** A dish as stored (the dishes table). */
export type DishRow = {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  local_name: string | null;
  transliteration: string | null;
  country_code: string;
  category: DishCategory;
  description: string | null;
  flags: DishFlag[];
  status: DishStatus;
  tried_on: string | null;
  city_id: string | null;
  city_name: string | null;
  place_id: string | null;
  trip_id: string | null;
  rating: number | null;
  price: number | null;
  currency: string | null;
  notes: string | null;
  source: DishSource;
};

/** A dish for the screen: the row with its city and place names and its first photo. */
export type DishView = DishRow & { cityLabel: string | null; placeName: string | null; photo: { id: string; thumbUrl: string | null; url: string | null } | null; photoCount: number };

// ---------- duplicates ----------

/**
 * A spelling-tolerant key for a dish name: folded case, accents and punctuation (normalizeName), no spaces, and the
 * usual transliteration variants made the same (y/i, kh/h, shch/sch/sh, tch/ch, ck/k, doubled letters).
 * "Pelmeni" and "Pelmeny", "Shashlik" and "Shashlyk" share a key.
 */
export function dishKey(name: string | null | undefined): string {
  return normalizeName(name ?? "")
    .replace(/\s+/g, "")
    .replace(/shch/g, "sh")
    .replace(/tch/g, "ch")
    .replace(/sch/g, "sh")
    .replace(/kh/g, "h")
    .replace(/ck/g, "k")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
}

/** How alike two dish names look after folding: at least this is "the same dish" (Borscht and Borsch). */
export const DISH_SIMILARITY = 0.8;

/** The same dish name, give or take spelling. */
export function sameDishName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = dishKey(a);
  const y = dishKey(b);
  if (!x || !y) return false;
  return x === y || nameSimilarity(x, y) >= DISH_SIMILARITY;
}

type DishLike = { id?: string; name: string; local_name?: string | null; transliteration?: string | null; country_code: string };

/**
 * The dish already on my list that this one duplicates: same country, and a name that matches the other's name,
 * local name or transliteration (fuzzy). Dishes of another country never match: Turkish and Greek "baklava" are
 * two entries.
 */
export function findDishDuplicate<T extends DishLike>(draft: DishLike, dishes: readonly T[], exceptId?: string | null): T | null {
  const code = draft.country_code.toUpperCase();
  const names = (d: DishLike) => [d.name, d.local_name, d.transliteration].filter((n): n is string => Boolean(n?.trim()));
  const mine = names(draft);
  for (const d of dishes) {
    if (d.id && d.id === exceptId) continue;
    if (d.country_code.toUpperCase() !== code) continue;
    const theirs = names(d);
    if (mine.some((a) => theirs.some((b) => sameDishName(a, b)))) return d;
  }
  return null;
}

/** Splits drafts into new ones and those already on the list (or twice in the drafts). */
export function splitDuplicates<T extends DishLike>(drafts: readonly T[], existing: readonly DishLike[]): { fresh: T[]; duplicates: { draft: T; of: string }[] } {
  const fresh: T[] = [];
  const duplicates: { draft: T; of: string }[] = [];
  for (const d of drafts) {
    const hit = findDishDuplicate(d, existing) ?? findDishDuplicate(d, fresh);
    if (hit) duplicates.push({ draft: d, of: hit.name });
    else fresh.push(d);
  }
  return { fresh, duplicates };
}

// ---------- filters and groups ----------

export type DishFilters = { country: string | null; category: DishCategory | null; status: DishStatus | null; /** At least this many stars; only tried dishes have any. */ minRating: number | null; query?: string };
export const NO_FILTERS: DishFilters = { country: null, category: null, status: null, minRating: null, query: "" };

export function filterDishes<T extends DishRow>(dishes: readonly T[], f: DishFilters): T[] {
  const q = f.query?.trim() ? normalizeName(f.query) : "";
  return dishes.filter(
    (d) =>
      (!f.country || d.country_code === f.country) &&
      (!f.category || d.category === f.category) &&
      (!f.status || d.status === f.status) &&
      (!f.minRating || (d.rating ?? 0) >= f.minRating) &&
      (!q || [d.name, d.local_name, d.transliteration].some((n) => n && normalizeName(n).includes(q))),
  );
}

/** To try first, then tried; best rated and newest first among tried, by name among the rest. */
export function sortDishes<T extends DishRow>(dishes: readonly T[]): T[] {
  return [...dishes].sort(
    (a, b) =>
      (a.status === b.status ? 0 : a.status === "to_try" ? -1 : 1) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      (b.tried_on ?? "").localeCompare(a.tried_on ?? "") ||
      compareText(a.name, b.name),
  );
}

export type CountryGroup<T> = { code: string; dishes: T[]; tried: number; total: number };

/** Dishes by country, the country with the most tried first (then by name). */
export function groupByCountry<T extends DishRow>(dishes: readonly T[], nameOf: (code: string) => string): CountryGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const d of dishes) (map.get(d.country_code) ?? map.set(d.country_code, []).get(d.country_code)!).push(d);
  return [...map]
    .map(([code, list]) => ({ code, dishes: sortDishes(list), tried: list.filter((d) => d.status === "tried").length, total: list.length }))
    .sort((a, b) => b.tried - a.tried || b.total - a.total || compareText(nameOf(a.code), nameOf(b.code)));
}

// ---------- numbers: Stats, badges, recap ----------

/** One dish for Stats and badges. `date` is the day it was tried (null while To try or undated). */
export type StatsDish = { id: string; name: string; code: string; category: DishCategory; status: DishStatus; date: string | null; rating: number | null };

export type FoodStats = {
  tried: number;
  toTry: number;
  /** Countries whose dishes I tried. */
  cuisines: string[];
  /** Rated 5 stars. */
  favorites: StatsDish[];
  streetFood: number;
};

/** Rows (or views) to the Stats shape. */
export function statsDishesOf(rows: readonly Pick<DishRow, "id" | "name" | "country_code" | "category" | "status" | "tried_on" | "rating">[]): StatsDish[] {
  return rows.map((d) => ({ id: d.id, name: d.name, code: d.country_code, category: d.category, status: d.status, date: d.status === "tried" ? d.tried_on : null, rating: d.rating }));
}

/** Tried dishes count in the year they were tried; "all" counts every tried dish, dated or not. */
export function foodStats(dishes: readonly StatsDish[], year: number | "all" = "all"): FoodStats {
  const inYear = (d: StatsDish) => year === "all" || d.date?.startsWith(String(year));
  const tried = dishes.filter((d) => d.status === "tried" && inYear(d));
  return {
    tried: tried.length,
    toTry: dishes.filter((d) => d.status === "to_try").length,
    cuisines: [...new Set(tried.map((d) => d.code))].sort(),
    favorites: tried.filter((d) => d.rating === 5).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || compareText(a.name, b.name)),
    streetFood: tried.filter((d) => d.category === "street_food").length,
  };
}

/** Tried dishes up to a day, for badge replays: undated ones count from the start. */
export function triedBy(dishes: readonly StatsDish[], cutoff: string) {
  return dishes.filter((d) => d.status === "tried" && (!d.date || d.date <= cutoff));
}

// ---------- the "Tried it" sheet ----------

type TripLike = { id: string; start_date: string | null; end_date: string | null };
type CountryLike = { id: string; trip_id: string; country_code?: string; arrive_date: string | null; depart_date: string | null };
type CityLike = { id: string; trip_country_id: string; arrive_date?: string | null; depart_date?: string | null; country_code?: string };

/**
 * The trip city a date falls in, across all trips: "city (from the date)" in the Tried it sheet. When the dish
 * has a country, a city of that country wins.
 */
export function cityOnDate(date: string | null | undefined, trips: readonly TripLike[], countries: readonly CountryLike[], cities: readonly CityLike[], countryCode?: string | null): { cityId: string; tripId: string } | null {
  if (!date) return null;
  const hits: { cityId: string; tripId: string; code: string | null }[] = [];
  for (const t of trips) {
    const p = placeOnDate(date, t.id, countries as CountryLike[], cities as CityLike[]);
    for (const o of p.options) if (o.cityId) hits.push({ cityId: o.cityId, tripId: t.id, code: cities.find((c) => c.id === o.cityId)?.country_code ?? null });
  }
  const pick = (countryCode && hits.filter((h) => h.code === countryCode.toUpperCase()).at(-1)) || hits.at(-1);
  return pick ? { cityId: pick.cityId, tripId: pick.tripId } : null;
}

// ---------- AI suggestions ----------

export const aiDishSchema = z.object({
  name: z.string().trim().min(1).max(120),
  local_name: z.string().trim().max(120).nullable(),
  transliteration: z.string().trim().max(120).nullable(),
  category: z.enum(DISH_CATEGORIES),
  description: z.string().trim().max(500).nullable(),
  flags: z.array(z.enum(DISH_FLAGS)).max(6),
});
export type AiDish = z.infer<typeof aiDishSchema>;
export const aiDishListSchema = z.object({ dishes: z.array(aiDishSchema).min(1).max(20) });

/** What the cheap extraction model is asked for. `country` is the English country name. */
export function suggestInstructions(country: string, code: string) {
  return `List the 12 most iconic dishes and drinks a visitor to ${country} (${code}) should try: national dishes, famous street food, typical breakfasts, soups, breads or pastries, desserts and drinks, as locals really eat them. For each: "name" = the usual English name, "local_name" = the name in the local language and its native script (null if the same as the English name), "transliteration" = a simple Latin-letter spelling of the local name (null when the local script is Latin), "category" = one of ${DISH_CATEGORIES.join(", ")}, "description" = one plain sentence on what it is (max 160 characters), "flags" = the dietary flags that usually apply, from ${DISH_FLAGS.join(", ")} (vegetarian also when vegan; pork or alcohol only when it is a usual ingredient). Real, well-known dishes only; no restaurants, no brands, no duplicates. Skip dishes listed as already saved in the input.`;
}

/** Cleans a model's dish: trimmed text, no local name that only repeats the English one, unique flags. */
export function tidyAiDish(d: AiDish): AiDish {
  const clean = (s: string | null) => (s?.trim() ? s.trim() : null);
  const raw = clean(d.local_name);
  // A "local name" that only repeats the English one is no local name, and then neither is its transliteration.
  const local = raw && dishKey(raw) !== dishKey(d.name) ? raw : null;
  const flags = [...new Set(d.flags)];
  if (flags.includes("vegan") && !flags.includes("vegetarian")) flags.push("vegetarian");
  return {
    name: d.name.trim(),
    local_name: local,
    transliteration: local ? clean(d.transliteration) : null,
    category: d.category,
    description: clean(d.description),
    flags: DISH_FLAGS.filter((f) => flags.includes(f)),
  };
}

// ---------- CSV ----------

export const DISH_CSV_HEADER = ["Name", "Local name", "Transliteration", "Country", "Category", "Status", "Tried on", "City", "Place", "Rating", "Price", "Currency", "Flags", "Description", "Notes", "Source"];

export function dishCsvRow(d: DishView, countryName: (code: string) => string): unknown[] {
  return [
    d.name,
    d.local_name ?? "",
    d.transliteration ?? "",
    countryName(d.country_code),
    DISH_CATEGORY_META[d.category].label,
    DISH_STATUS_LABELS[d.status],
    d.tried_on ?? "",
    d.cityLabel ?? "",
    d.placeName ?? "",
    d.rating ?? "",
    d.price ?? "",
    d.currency ?? "",
    d.flags.map((f) => DISH_FLAG_LABELS[f]).join("; "),
    d.description ?? "",
    d.notes ?? "",
    d.source === "ai" ? "AI suggestion" : "Manual",
  ];
}
