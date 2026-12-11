import { tr } from "@/lib/i18n";
/**
 * The Year Recap as one pure module: which years have a story, which photos count, and the data of every
 * slide. No database, no DOM, no clock. The numbers come from the shared Travel Stats model (lib/stats.ts),
 * so a recap never disagrees with /stats.
 *
 * Rules:
 * - A year is "travelled" when it has a completed trip day (an ongoing trip counts up to today). Dream and
 *   cancelled trips never count, and sample trips are left out before this module sees anything. A trip
 *   across New Year counts in both years, day by day.
 * - A year is "planning" when nothing was travelled in it, it isn't in the future, and a real trip that
 *   hasn't started yet was created in it or starts in it or the year after.
 * - Photo EXIF dates, cover pictures, dream trips and sample data never make a year.
 * - Only my own uploads count as photos: memory photos and place photos, never a downloaded cover. A photo
 *   belongs to its memory's date (or its place visit), unless I chose "Use date" for its own EXIF date.
 *   Private memories and memories marked "Leave out of recap" give no photos, quotes or moods.
 */
import { BADGES, badgeStates, tierName } from "@/lib/badges";
import { continentOfCountry, type Continent } from "@/lib/continents";
import { countryFlag, countryName } from "@/lib/countries";
import { differenceInCalendarDays } from "date-fns";
import { toDate } from "@/lib/dates";
import type { RecapPrefs } from "@/lib/prefs";
import { buildModel, computeStats, eachDay, EARTH_CIRCUMFERENCE_KM, FLIGHT_OVERHEAD_H, FLIGHT_SPEED_KMH, type StatsInput, type StatsModel } from "@/lib/stats";
import { compareText } from "@/lib/format";

// ---------- input ----------

/** What the stats input doesn't hold about a trip. `coverUrl` is set only when the cover is my own upload. */
export type RecapTripMeta = { id: string; createdAt: string; coverUrl: string | null };
export type RecapPlaceMeta = { id: string; status: string; rating: number | null; mustSee: boolean };
export type RecapMemory = {
  id: string;
  tripId: string;
  cityId: string | null;
  date: string;
  title: string | null;
  body: string | null;
  mood: string | null;
  favorite: boolean;
  isPrivate: boolean;
  /** "Leave out of recap" on the memory. */
  excluded: boolean;
  coverPhotoId: string | null;
  /** The lowest temperature of the memory's weather snapshot, °C. */
  tmin: number | null;
};
/** A photo row, before the rules. `memoryId` or `placeId` says what it hangs off. */
export type RecapPhotoRow = {
  id: string;
  url: string | null;
  thumbUrl: string | null;
  caption: string | null;
  memoryId: string | null;
  placeId: string | null;
  takenAt: string | null;
  /** "Use date": the photo's EXIF date was accepted in place of its memory's. */
  useOwnDate: boolean;
  /** "upload" is mine; anything else is a downloaded cover. */
  source: string;
  /** A provider credit: a downloaded picture, whatever `source` says. */
  attribution: string | null;
  order: number;
};
/** A photo I took of a dish in the Food log (only my own uploads ever get here). */
export type RecapDishPhoto = { id: string; dishId: string; url: string | null; thumbUrl: string | null };
/** Preparation for one trip: bookings made, packing done, entry requirements sorted. */
export type RecapPrep = { tripId: string; bookings: number; packed: number; packing: number; docsReady: number; docs: number };

export type RecapInput = {
  stats: StatsInput;
  trips: RecapTripMeta[];
  places: RecapPlaceMeta[];
  memories: RecapMemory[];
  photos: RecapPhotoRow[];
  prep: RecapPrep[];
  /** City id → typical daily low per month (12 values, °C), for "coldest day" when nothing was measured. */
  climate: Record<string, number[]>;
  /** City id → how I got there. */
  cityModes: Record<string, string | null>;
  /** Expense id → city id, for the priciest city. */
  expenseCities: Record<string, string | null>;
  /** Photos of tried dishes, in my order (the dishes themselves are in `stats.food`). */
  dishPhotos?: RecapDishPhoto[];
  prefs: RecapPrefs;
};

// ---------- years ----------

export type RecapYearKind = "travelled" | "planning";
export type RecapYear = { year: number; kind: RecapYearKind };

const yearOf = (iso: string) => Number(iso.slice(0, 4));

/** Real trips that haven't started: what a planning year is made of. */
function upcomingTrips(model: StatsModel) {
  return model.trips.filter((t) => model.phaseOf.get(t.id) === "planned");
}

/** The trips a planning year is about. */
function planningTripIds(input: RecapInput, model: StatsModel, year: number) {
  const created = new Map(input.trips.map((t) => [t.id, t.createdAt]));
  return upcomingTrips(model)
    .filter((t) => {
      const c = created.get(t.id);
      const start = t.start ?? t.end;
      return (c && yearOf(c) === year) || (start && (yearOf(start) === year || yearOf(start) === year + 1));
    })
    .map((t) => t.id);
}

function travelledYears(model: StatsModel) {
  const out = new Set<number>();
  for (const d of model.days.values()) if (d.phase === "completed") out.add(yearOf(d.date));
  return out;
}

/** Every year with a story, newest first. */
export function recapYears(input: RecapInput, model: StatsModel = buildModel(input.stats)): RecapYear[] {
  const thisYear = yearOf(input.stats.today);
  const travelled = travelledYears(model);
  const years = new Map<number, RecapYearKind>();
  for (const y of travelled) years.set(y, "travelled");
  const candidates = new Set<number>();
  const created = new Map(input.trips.map((t) => [t.id, t.createdAt]));
  for (const t of upcomingTrips(model)) {
    const c = created.get(t.id);
    if (c) candidates.add(yearOf(c));
    const start = t.start ?? t.end;
    if (start) {
      candidates.add(yearOf(start));
      candidates.add(yearOf(start) - 1);
    }
  }
  for (const y of candidates) if (y <= thisYear && !travelled.has(y) && planningTripIds(input, model, y).length) years.set(y, "planning");
  return [...years].map(([year, kind]) => ({ year, kind })).sort((a, b) => b.year - a.year);
}

/** The latest travelled year; without one, this year's (or the latest) planning year. */
export function defaultRecapYear(years: RecapYear[], today: string): number | null {
  const travelled = years.find((y) => y.kind === "travelled");
  if (travelled) return travelled.year;
  return (years.find((y) => y.year === yearOf(today)) ?? years[0])?.year ?? null;
}

/** Which year the dashboard offers. A card from 1 December to 31 January, otherwise a small link. */
export function recapEntry(today: string, years: RecapYear[]) {
  const y = yearOf(today);
  const m = Number(today.slice(5, 7));
  const seasonal = m === 12 ? y : m === 1 ? y - 1 : null;
  const hit = seasonal === null ? undefined : years.find((x) => x.year === seasonal);
  if (hit) return { year: hit.year, kind: hit.kind, prominent: true };
  const latest = years.find((x) => x.year <= y);
  return latest ? { year: latest.year, kind: latest.kind, prominent: false } : null;
}

// ---------- photos ----------

export type RecapPhoto = { id: string; url: string | null; thumbUrl: string | null; caption: string | null; date: string; memoryId: string | null; cityId: string | null; score: number };

/** Memories that may appear in a recap: not private, not left out. */
export const recapMemories = (input: RecapInput) => input.memories.filter((m) => !m.isPrivate && !m.excluded);

/** My own photos, each with the date it belongs to, best first. */
export function recapPhotos(input: RecapInput): RecapPhoto[] {
  const memories = new Map(recapMemories(input).map((m) => [m.id, m]));
  const covers = new Set(input.memories.flatMap((m) => (m.coverPhotoId ? [m.coverPhotoId] : [])));
  const placeCity = new Map(input.stats.places.map((p) => [p.id, p.cityId]));
  const cityDate = new Map(input.stats.cities.map((c) => [c.id, c.arrive ?? c.depart]));
  const seen = new Set<string>();
  const out: RecapPhoto[] = [];
  for (const p of input.photos) {
    if (seen.has(p.id) || p.source !== "upload" || p.attribution || !(p.url || p.thumbUrl)) continue;
    const own = p.useOwnDate && p.takenAt ? p.takenAt.slice(0, 10) : null;
    let date: string | null = null;
    let cityId: string | null = null;
    let favorite = false;
    if (p.memoryId) {
      const m = memories.get(p.memoryId);
      // A photo of a private or left-out memory stays out, even with its own date.
      if (!m) continue;
      date = own ?? m.date;
      cityId = m.cityId;
      favorite = m.favorite;
    } else if (p.placeId) {
      cityId = placeCity.get(p.placeId) ?? null;
      date = own ?? (cityId ? (cityDate.get(cityId) ?? null) : null);
    }
    if (!date) continue;
    seen.add(p.id);
    const score = (favorite ? 4 : 0) + (covers.has(p.id) ? 2 : 0) + (p.caption?.trim() ? 1 : 0);
    out.push({ id: p.id, url: p.url, thumbUrl: p.thumbUrl, caption: p.caption?.trim() || null, date, memoryId: p.memoryId, cityId, score });
  }
  // Best first; among equals, the order I put them in, then by date.
  const order = new Map(input.photos.map((p) => [p.id, p.order]));
  return out.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

// ---------- slides ----------

export type RecapCountry = { code: string; name: string; flag: string; isNew: boolean };
export type RoutePoint = { name: string; lat: number; lng: number; mode: string | null; tripId: string };
export type FirstItem = { kind: "country" | "continent" | "winter" | "train" | "flight" | "solo" | "firstTrip"; label: string };
export type RecapBadge = { id: string; title: string; tierName: string | null; date: string };

export type RecapSlide =
  | { key: "cover"; photos: RecapPhoto[] }
  | { key: "numbers"; countries: number; cities: number; days: number }
  | { key: "map"; route: RoutePoint[]; countries: string[]; dashed: boolean }
  | { key: "flags"; countries: RecapCountry[]; newCount: number }
  | { key: "distance"; km: number; laps: number; flights: number; trains: number; transitHours: number }
  | { key: "flights"; count: number; km: number; hours: number; longest: { route: string; km: number } | null; topAirline: { name: string; count: number } | null }
  | { key: "months"; months: number[]; busiest: number; days: string[] }
  | { key: "topCity"; name: string; code: string; flag: string; days: number; places: number; photo: RecapPhoto | null }
  | { key: "places"; count: number; categories: { category: string; count: number }[]; favorites: { name: string; rating: number | null; mustSee: boolean }[] }
  | { key: "food"; count: number; cuisines: string[]; favorites: string[]; photos: RecapPhoto[] }
  | { key: "firsts"; items: FirstItem[] }
  | { key: "extremes"; coldest: { tmin: number; city: string; date: string | null; measured: boolean } | null; north: { city: string; lat: number } | null; farthest: { city: string; km: number } | null }
  | { key: "memory"; id: string; title: string | null; excerpt: string; date: string; city: string | null; photo: RecapPhoto | null }
  | { key: "moods"; moods: { mood: string; count: number; pct: number }[]; total: number }
  | { key: "photos"; photos: RecapPhoto[]; more: number; total: number }
  | { key: "money"; total: number; perDay: number; currency: string; city: { name: string; amount: number } | null; category: { category: string; amount: number } | null }
  | { key: "badges"; badges: RecapBadge[] }
  | { key: "next"; title: string; countries: string[]; start: string; daysToGo: number }
  | { key: "outro"; countries: number; cities: number; days: number; km: number; places: number; photos: number }
  // planning year
  | { key: "planCover"; photos: string[] }
  | { key: "tripsPlanned"; trips: { id: string; title: string; start: string | null; end: string | null; flags: string[] }[] }
  | { key: "plannedNumbers"; countries: number; cities: number; days: number; places: number }
  | { key: "prep"; bookings: number; packingPct: number | null; docsReady: number; docs: number }
  | { key: "countdown"; title: string; start: string; daysToGo: number }
  | { key: "someday"; route: RoutePoint[]; countries: string[] }
  | { key: "planOutro"; nextYear: number; trips: number; countries: number; days: number };

export type RecapSlideKey = RecapSlide["key"];

export type RecapStory = { year: number; kind: RecapYearKind; slides: RecapSlide[]; photos: RecapPhoto[]; currency: string };

/** Seconds each slide stays up at normal speed: more to read or watch, more time. */
const SECONDS: Record<RecapSlideKey, number> = {
  cover: 5,
  numbers: 6,
  map: 8,
  flags: 5,
  distance: 6,
  flights: 6,
  months: 6,
  topCity: 6,
  places: 7,
  food: 6,
  firsts: 6,
  extremes: 6,
  memory: 8,
  moods: 5,
  photos: 7,
  money: 6,
  badges: 6,
  next: 5,
  outro: 7,
  planCover: 5,
  tripsPlanned: 7,
  plannedNumbers: 6,
  prep: 6,
  countdown: 5,
  someday: 6,
  planOutro: 6,
};
const SPEED: Record<RecapPrefs["speed"], number> = { slow: 1.3, normal: 1, fast: 0.75 };

export function slideSeconds(key: RecapSlideKey, speed: RecapPrefs["speed"] = "normal") {
  return SECONDS[key] * SPEED[speed];
}

/** Seconds per slide for a video of at most `max` seconds: shorter slides when the story is long. */
export function videoSlideSeconds(keys: RecapSlideKey[], max = 60) {
  const natural = keys.map((k) => SECONDS[k] * 0.75);
  const total = natural.reduce((s, x) => s + x, 0);
  const k = total > max ? max / total : 1;
  return natural.map((s) => Math.max(2.5, s * k));
}

/** Plain text from markdown, cut at a word. */
export function excerpt(body: string, max = 160) {
  const text = body
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")
    .replace(/[*_`#>~[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "").replace(/[\s,.;:]+$/, "")}…`;
}

const WINTER = new Set(["12", "01", "02"]);
/** Rough door-to-door speeds for the hours in transit, km/h. Flights use the stats module's rule. */
const GROUND_KMH: Record<string, number> = { train: 90, bus: 60, car: 70, ferry: 30, bike: 15, walk: 5 };

function transitHours(legs: { mode: string | null; km: number | null }[]) {
  let h = 0;
  for (const l of legs) {
    const km = l.km ?? 0;
    if (!km) continue;
    h += l.mode === "flight" || !l.mode ? km / FLIGHT_SPEED_KMH + FLIGHT_OVERHEAD_H : km / (GROUND_KMH[l.mode] ?? 60);
  }
  return h;
}

const cityKey = (c: { name: string; code: string }) => `${c.name.trim().toLowerCase()}|${c.code}`;
const inYear = (d: string | null | undefined, year: number) => Boolean(d) && d!.startsWith(`${year}-`);

/** The Food slide: how many dishes, from how many cuisines, the 5-star ones and up to three of my dish photos (best rated first). */
export function foodSlide(dishes: NonNullable<StatsInput["food"]>, dishPhotos: RecapDishPhoto[]): Extract<RecapSlide, { key: "food" }> {
  const ranked = [...dishes].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (a.date ?? "").localeCompare(b.date ?? "") || compareText(a.name, b.name));
  const byDish = new Map<string, RecapDishPhoto>();
  for (const p of dishPhotos) if (!byDish.has(p.dishId) && (p.url || p.thumbUrl)) byDish.set(p.dishId, p);
  const photos: RecapPhoto[] = ranked.flatMap((d) => {
    const p = byDish.get(d.id);
    return p ? [{ id: p.id, url: p.url, thumbUrl: p.thumbUrl, caption: d.name, date: d.date ?? "", memoryId: null, cityId: null, score: d.rating ?? 0 }] : [];
  });
  return {
    key: "food",
    count: dishes.length,
    cuisines: [...new Set(dishes.map((d) => d.code))].sort(),
    favorites: ranked.filter((d) => d.rating === 5).slice(0, 3).map((d) => d.name),
    photos: photos.slice(0, 3),
  };
}

function routeFor(input: RecapInput, cities: StatsInput["cities"]): RoutePoint[] {
  return [...cities]
    .filter((c) => c.lat != null && c.lng != null)
    .sort((a, b) => (a.arrive ?? "9999").localeCompare(b.arrive ?? "9999") || a.tripId.localeCompare(b.tripId))
    .map((c) => ({ name: c.name, lat: c.lat!, lng: c.lng!, mode: input.cityModes[c.id] ?? null, tripId: c.tripId }));
}

/** The story of one year. Slides without data are left out, so a quiet year gets a short story. */
export function computeStory(input: RecapInput, year: number, model: StatsModel = buildModel(input.stats)): RecapStory {
  const years = recapYears(input, model);
  const kind = years.find((y) => y.year === year)?.kind;
  const photos = recapPhotos(input);
  const base = { year, photos: [] as RecapPhoto[], currency: input.stats.currency };
  if (!kind) return { ...base, kind: "travelled", slides: [] };
  if (kind === "planning") return { ...base, kind, slides: planningSlides(input, model, year) };
  const own = photos.filter((p) => inYear(p.date, year));
  return { ...base, kind, photos: own, slides: travelledSlides(input, model, year, own, years) };
}

function travelledSlides(input: RecapInput, model: StatsModel, year: number, photos: RecapPhoto[], years: RecapYear[]): RecapSlide[] {
  const today = input.stats.today;
  const view = computeStats(model, year);
  const prefs = input.prefs;
  const slides: (RecapSlide | null)[] = [];
  const days = [...model.days.values()].filter((d) => d.phase === "completed" && inYear(d.date, year)).map((d) => d.date).sort();
  const daySet = new Set(days);
  const cities = model.cities.filter((c) => c.phase === "completed" && (inYear(c.arrive, year) || inYear(c.depart, year) || (c.arrive && c.depart && c.arrive < `${year}-01-01` && c.depart > `${year}-12-31`)));
  const cityName = new Map(input.stats.cities.map((c) => [c.id, c.name]));
  const countryCodes = view.countries.visitedCodes;

  // 1. Cover
  slides.push({ key: "cover", photos: photos.slice(0, Math.max(1, Math.min(6, prefs.featuredPhotos))) });

  // 2. Numbers
  const cityCount = new Set(cities.map(cityKey)).size;
  slides.push({ key: "numbers", countries: countryCodes.length, cities: cityCount, days: days.length });

  // 3. Map
  const route = routeFor(input, cities);
  slides.push(route.length ? { key: "map", route, countries: countryCodes, dashed: false } : null);

  // 4. Flags: new means the first visit ever, in Atlas.
  const firstVisit = new Map<string, string>();
  for (const s of model.stays) {
    if (s.phase !== "completed" || !s.arrive) continue;
    const prev = firstVisit.get(s.code);
    if (!prev || s.arrive < prev) firstVisit.set(s.code, s.arrive);
  }
  const countries: RecapCountry[] = countryCodes.map((code) => ({ code, name: countryName(code), flag: countryFlag(code), isNew: inYear(firstVisit.get(code), year) || !firstVisit.has(code) }));
  slides.push(countries.length ? { key: "flags", countries, newCount: countries.filter((c) => c.isNew).length } : null);

  // 5. Distance
  const legs = model.legs.filter((l) => l.phase === "completed" && inYear(l.date, year));
  const dist = view.distance.completed;
  // With a flight log, its flights and real hours in the air replace the estimate for flights.
  const logged = (input.stats.flights ?? []).filter((x) => x.status === "completed" && inYear(x.date, year));
  const hasLog = (input.stats.flights ?? []).length > 0;
  const transit = hasLog ? transitHours(legs.filter((l) => l.mode && l.mode !== "flight")) + logged.reduce((sum, x) => sum + x.minutes, 0) / 60 : transitHours(legs);
  slides.push(dist.km > 0 ? { key: "distance", km: dist.km, laps: dist.km / EARTH_CIRCUMFERENCE_KM, flights: dist.flights, trains: legs.filter((l) => l.mode === "train").length, transitHours: Math.round(transit) } : null);

  // 5b. Flights, from the flight log (Settings → Year recap can leave it out).
  if (logged.length && prefs.includeFlights) {
    const longest = [...logged].sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0]!;
    const perAirline = new Map<string, { name: string; count: number }>();
    for (const x of logged) {
      if (!x.airline) continue;
      const cur = perAirline.get(x.airline) ?? { name: x.airlineName ?? x.airline, count: 0 };
      cur.count++;
      perAirline.set(x.airline, cur);
    }
    const top = [...perAirline.values()].sort((a, b) => b.count - a.count || compareText(a.name, b.name))[0] ?? null;
    slides.push({
      key: "flights",
      count: logged.length,
      km: Math.round(logged.reduce((sum, x) => sum + (x.km ?? 0), 0)),
      hours: Math.round(logged.reduce((sum, x) => sum + x.minutes, 0) / 60),
      longest: longest.km ? { route: longest.route, km: longest.km } : null,
      topAirline: top,
    });
  }

  // 6. Months
  const months = Array.from({ length: 12 }, () => 0);
  for (const d of days) months[Number(d.slice(5, 7)) - 1]!++;
  const peak = Math.max(...months);
  slides.push(peak > 0 ? { key: "months", months, busiest: months.indexOf(peak), days } : null);

  // 7. Top city: the most days on the road there.
  const perCity = new Map<string, { name: string; code: string; ids: string[]; days: Set<string> }>();
  for (const c of cities) {
    const k = cityKey(c);
    const row = perCity.get(k) ?? perCity.set(k, { name: c.name, code: c.code, ids: [], days: new Set() }).get(k)!;
    row.ids.push(c.id);
    if (c.arrive && c.depart) {
      for (const d of eachDay(c.arrive, c.depart)) if (daySet.has(d)) row.days.add(d);
    } else if (c.arrive && daySet.has(c.arrive)) row.days.add(c.arrive);
  }
  const top = [...perCity.values()].sort((a, b) => b.days.size - a.days.size || compareText(a.name, b.name))[0];
  const placeStatus = new Map(input.places.map((p) => [p.id, p]));
  if (top && top.days.size > 0) {
    const ids = new Set(top.ids);
    slides.push({
      key: "topCity",
      name: top.name,
      code: top.code,
      flag: countryFlag(top.code),
      days: top.days.size,
      places: model.places.filter((p) => ids.has(p.cityId) && placeStatus.get(p.id)?.status === "visited").length,
      photo: photos.find((p) => p.cityId && ids.has(p.cityId)) ?? null,
    });
  }

  // 8. Places: the shared definition (places of completed cities), split by category.
  const cityIds = new Set(cities.map((c) => c.id));
  const places = model.places.filter((p) => cityIds.has(p.cityId) && p.phase === "completed");
  const uniquePlaces = new Map(places.map((p) => [`${p.name.trim().toLowerCase()}|${p.code}`, p]));
  const byCategory = new Map<string, number>();
  for (const p of uniquePlaces.values()) byCategory.set(p.category ?? "other", (byCategory.get(p.category ?? "other") ?? 0) + 1);
  const favorites = [...uniquePlaces.values()]
    .map((p) => ({ p, meta: placeStatus.get(p.id) }))
    .filter((x) => x.meta?.status === "visited" && (x.meta.mustSee || x.meta.rating))
    .sort((a, b) => Number(b.meta!.mustSee) - Number(a.meta!.mustSee) || (b.meta!.rating ?? 0) - (a.meta!.rating ?? 0) || compareText(a.p.name, b.p.name))
    .slice(0, 3)
    .map((x) => ({ name: x.p.name, rating: x.meta!.rating, mustSee: x.meta!.mustSee }));
  slides.push(
    uniquePlaces.size
      ? {
          key: "places",
          count: uniquePlaces.size,
          categories: [...byCategory].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)).slice(0, 4),
          favorites,
        }
      : null,
  );

  // 8b. Food, from the Food log (Settings → Year recap can leave it out): dishes tried this year, my own photos only.
  const dishes = (input.stats.food ?? []).filter((d) => d.status === "tried" && inYear(d.date, year));
  if (dishes.length && prefs.includeFood) slides.push(foodSlide(dishes, input.dishPhotos ?? []));

  // 9. Firsts
  slides.push(firsts(model, year, days, countries, years));

  // 10. Extremes
  slides.push(extremes(input, model, year, view, cities, cityName));

  // 11. Memories: a quote, then the moods.
  const memories = recapMemories(input).filter((m) => inYear(m.date, year) && model.phaseOf.has(m.tripId));
  const withText = memories.filter((m) => (m.body ?? "").trim());
  const pick = [...withText].sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.body ?? "").trim().length - (a.body ?? "").trim().length)[0];
  if (pick) {
    const own = photos.filter((p) => p.memoryId === pick.id);
    slides.push({
      key: "memory",
      id: pick.id,
      title: pick.title,
      excerpt: excerpt(pick.body ?? ""),
      date: pick.date,
      city: pick.cityId ? (cityName.get(pick.cityId) ?? null) : null,
      photo: own.find((p) => p.id === pick.coverPhotoId) ?? own[0] ?? null,
    });
  }
  const moods = new Map<string, number>();
  for (const m of memories) if (m.mood?.trim()) moods.set(m.mood.trim(), (moods.get(m.mood.trim()) ?? 0) + 1);
  const moodTotal = [...moods.values()].reduce((s, n) => s + n, 0);
  slides.push(
    moodTotal >= 2
      ? {
          key: "moods",
          total: moodTotal,
          moods: [...moods]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 5)
            .map(([mood, count]) => ({ mood, count, pct: Math.round((count / moodTotal) * 100) })),
        }
      : null,
  );

  // 12. Photos: only my own, and only when there are some.
  slides.push(photos.length ? { key: "photos", photos: photos.slice(0, 12), more: Math.max(0, photos.length - 12), total: photos.length } : null);

  // 13. Money: off unless turned on in Settings.
  if (prefs.includeMoney && view.spending.total > 0) {
    const byCity = new Map<string, number>();
    const doneExpenses = model.expenses.filter((e) => e.phase === "completed" && e.kind === "actual" && inYear(e.date, year));
    for (const e of doneExpenses) {
      const c = input.expenseCities[e.id];
      const name = c ? cityName.get(c) : undefined;
      if (name) byCity.set(name, (byCity.get(name) ?? 0) + e.amount);
    }
    const city = [...byCity].sort((a, b) => b[1] - a[1])[0];
    const cat = view.spending.byCategory[0];
    slides.push({
      key: "money",
      total: Math.round(view.spending.total),
      perDay: Math.round(view.spending.perDay),
      currency: input.stats.currency,
      city: city ? { name: city[0], amount: Math.round(city[1]) } : null,
      category: cat ? { category: cat.category, amount: Math.round(cat.amount) } : null,
    });
  }

  // 14. Badges earned this year.
  const earned = badgeStates(model, year)
    .flatMap((b) => b.tierDates.flatMap((date, i) => (date && inYear(date, year) ? [{ id: b.def.id, title: b.def.title, tierName: tierName(b.def, i + 1), date }] : [])))
    .sort((a, b) => a.date.localeCompare(b.date));
  // One line per badge: its highest tier this year.
  const best = new Map<string, RecapBadge>();
  for (const b of earned) best.set(b.id, b);
  slides.push(best.size ? { key: "badges", badges: [...best.values()].slice(0, 6) } : null);

  // 15. Next: what's coming, for a recent year.
  const next = nextTrip(input, model);
  slides.push(next && year >= yearOf(today) - 1 ? { key: "next", title: next.title, countries: next.countries, start: next.start, daysToGo: next.daysToGo } : null);

  // 16. Outro
  slides.push({ key: "outro", countries: countryCodes.length, cities: cityCount, days: days.length, km: dist.km, places: uniquePlaces.size, photos: photos.length });

  return slides.filter((s): s is RecapSlide => s !== null);
}

function nextTrip(input: RecapInput, model: StatsModel) {
  const today = input.stats.today;
  const t = upcomingTrips(model)
    .filter((x) => x.start && x.start > today)
    .sort((a, b) => a.start!.localeCompare(b.start!))[0];
  if (!t) return null;
  const countries = [...new Set(input.stats.stays.filter((s) => s.tripId === t.id).map((s) => s.code))];
  return { id: t.id, title: t.title, countries, start: t.start!, daysToGo: differenceInCalendarDays(toDate(t.start!)!, toDate(today)!) };
}

function firsts(model: StatsModel, year: number, days: string[], countries: RecapCountry[], years: RecapYear[]): RecapSlide | null {
  const start = `${year}-01-01`;
  const items: FirstItem[] = [];
  const firstTravelled = years.filter((y) => y.kind === "travelled").map((y) => y.year).sort((a, b) => a - b)[0];
  if (firstTravelled === year) items.push({ kind: "firstTrip", label: "" });
  for (const c of countries.filter((x) => x.isNew).slice(0, 3)) items.push({ kind: "country", label: c.name });
  // Continents never visited before this year.
  const before = new Set<Continent>();
  const during = new Set<Continent>();
  for (const s of model.stays) {
    if (s.phase !== "completed" || !s.arrive) continue;
    const c = continentOfCountry(s.code);
    if (!c) continue;
    if (s.arrive < start) before.add(c);
    else if (inYear(s.arrive, year)) during.add(c);
  }
  for (const c of during) if (!before.has(c) && firstTravelled !== year) items.push({ kind: "continent", label: c });
  const allDone = [...model.days.values()].filter((d) => d.phase === "completed");
  if (days.some((d) => WINTER.has(d.slice(5, 7))) && !allDone.some((d) => d.date < start && WINTER.has(d.date.slice(5, 7)))) items.push({ kind: "winter", label: "" });
  const legs = model.legs.filter((l) => l.phase === "completed" && l.date);
  for (const mode of ["train", "flight"] as const) {
    if (legs.some((l) => l.mode === mode && inYear(l.date, year)) && !legs.some((l) => l.mode === mode && l.date! < start)) items.push({ kind: mode, label: "" });
  }
  const solo = (id: string) => model.trips.find((t) => t.id === id)?.travellers === 1;
  const soloYears = allDone.filter((d) => solo(d.tripId)).map((d) => yearOf(d.date));
  if (soloYears.length && Math.min(...soloYears) === year) items.push({ kind: "solo", label: "" });
  return items.length ? { key: "firsts", items: items.slice(0, 5) } : null;
}

function extremes(input: RecapInput, model: StatsModel, year: number, view: ReturnType<typeof computeStats>, cities: StatsModel["cities"], cityName: Map<string, string>): RecapSlide | null {
  // Coldest: measured in a memory's weather if any, otherwise the typical low of the coldest month I was there.
  const measured = recapMemories(input)
    .filter((m) => inYear(m.date, year) && m.tmin != null && model.phaseOf.has(m.tripId))
    .sort((a, b) => a.tmin! - b.tmin!)[0];
  let coldest: { tmin: number; city: string; date: string | null; measured: boolean } | null = null;
  if (measured) coldest = { tmin: measured.tmin!, city: measured.cityId ? (cityName.get(measured.cityId) ?? "") : "", date: measured.date, measured: true };
  else {
    for (const c of cities) {
      const lows = input.climate[c.id];
      const month = Number((c.arrive ?? c.depart ?? "").slice(5, 7));
      const t = lows && month ? lows[month - 1] : undefined;
      if (t != null && (!coldest || t < coldest.tmin)) coldest = { tmin: t, city: c.name, date: null, measured: false };
    }
  }
  const north = view.extremes.completed.find((e) => e.kind === "north");
  const far = view.extremes.completed.find((e) => e.kind === "farthest");
  const home = input.stats.home;
  const farKm = far ? Math.round(haversine(home, far)) : 0;
  const out = { key: "extremes" as const, coldest, north: north ? { city: north.city, lat: north.lat } : null, farthest: far && farKm > 0 ? { city: far.city, km: farKm } : null };
  return out.coldest || out.north || out.farthest ? out : null;
}

function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function planningSlides(input: RecapInput, model: StatsModel, year: number): RecapSlide[] {
  const ids = new Set(planningTripIds(input, model, year));
  const trips = model.trips.filter((t) => ids.has(t.id)).sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999") || compareText(a.title, b.title));
  if (!trips.length) return [];
  const slides: (RecapSlide | null)[] = [];
  const meta = new Map(input.trips.map((t) => [t.id, t]));
  const stays = input.stats.stays.filter((s) => ids.has(s.tripId));
  const cities = input.stats.cities.filter((c) => ids.has(c.tripId));
  const codes = [...new Set(stays.map((s) => s.code))];

  // Only covers I set myself; otherwise the slide is typographic.
  slides.push({ key: "planCover", photos: trips.flatMap((t) => (meta.get(t.id)?.coverUrl ? [meta.get(t.id)!.coverUrl!] : [])).slice(0, 4) });
  slides.push({ key: "tripsPlanned", trips: trips.map((t) => ({ id: t.id, title: t.title, start: t.start, end: t.end, flags: [...new Set(stays.filter((s) => s.tripId === t.id).map((s) => countryFlag(s.code)))] })) });
  const route = routeFor(input, cities);
  slides.push(route.length ? { key: "map", route, countries: codes, dashed: true } : null);
  const days = new Set(trips.flatMap((t) => model.tripDays.get(t.id) ?? []));
  const cityIds = new Set(cities.map((c) => c.id));
  const places = new Set(input.stats.places.filter((p) => cityIds.has(p.cityId)).map((p) => `${p.name.trim().toLowerCase()}|${p.code}`));
  slides.push({ key: "plannedNumbers", countries: codes.length, cities: new Set(cities.map(cityKey)).size, days: days.size, places: places.size });
  const prep = input.prep.filter((p) => ids.has(p.tripId));
  const sum = (k: keyof Omit<RecapPrep, "tripId">) => prep.reduce((s, p) => s + p[k], 0);
  const packing = sum("packing");
  slides.push(sum("bookings") || packing || sum("docs") ? { key: "prep", bookings: sum("bookings"), packingPct: packing ? Math.round((sum("packed") / packing) * 100) : null, docsReady: sum("docsReady"), docs: sum("docs") } : null);
  const next = nextTrip(input, model);
  slides.push(next && ids.has(next.id) ? { key: "countdown", title: next.title, start: next.start, daysToGo: next.daysToGo } : null);
  if (input.prefs.includeDreams) {
    const dreamIds = new Set(input.stats.trips.filter((t) => t.status === "dreaming").map((t) => t.id));
    const dreamRoute = routeFor(input, input.stats.cities.filter((c) => dreamIds.has(c.tripId)));
    slides.push(dreamRoute.length ? { key: "someday", route: dreamRoute, countries: [...new Set(input.stats.stays.filter((s) => dreamIds.has(s.tripId)).map((s) => s.code))] } : null);
  }
  slides.push({ key: "planOutro", nextYear: year + 1, trips: trips.length, countries: codes.length, days: days.size });
  return slides.filter((s): s is RecapSlide => s !== null);
}

// ---------- share ----------

/** The facts a public recap link shows. Money only when the owner turned it on and confirmed. */
export function shareFacts(story: RecapStory, includeMoney: boolean) {
  const find = <K extends RecapSlideKey>(k: K) => story.slides.find((s): s is Extract<RecapSlide, { key: K }> => s.key === k);
  const outro = find("outro");
  const planned = find("plannedNumbers");
  const money = includeMoney ? find("money") : undefined;
  return {
    planned: story.kind === "planning",
    countries: outro?.countries ?? planned?.countries ?? 0,
    cities: outro?.cities ?? planned?.cities ?? 0,
    days: outro?.days ?? planned?.days ?? 0,
    km: outro?.km ?? 0,
    places: outro?.places ?? planned?.places ?? 0,
    photos: outro?.photos ?? 0,
    money: money ? { total: money.total, perDay: money.perDay, currency: money.currency } : null,
  };
}

// ---------- On this day (dashboard) ----------

export type OnThisDayItem =
  | { kind: "memory"; id: string; date: string; yearsAgo: number; title: string; place: string | null; thumbUrl: string | null }
  | { kind: "photo"; id: string; date: string; yearsAgo: number; title: string; place: string | null; thumbUrl: string | null; url: string | null; caption: string | null };

/**
 * The anniversary of `today` closest to a date, in an earlier year, within a day either way. It looks
 * at neighbouring years too, so 1 January still matches a 31 December "today". Returns years ago, or null.
 */
export function yearsAgoIfAnniversary(date: string, today: string) {
  const d = toDate(date);
  const now = toDate(today);
  if (!d || !now) return null;
  const y = d.getFullYear();
  for (const year of [y, y - 1, y + 1]) {
    if (year >= now.getFullYear()) continue;
    const anniversary = new Date(year, now.getMonth(), now.getDate());
    if (Math.abs(differenceInCalendarDays(d, anniversary)) <= 1) return now.getFullYear() - year;
  }
  return null;
}

type OnThisDayMemory = { id: string; date: string; title: string | null; body: string | null; place: string | null; thumbUrl: string | null };
type OnThisDayPhoto = { id: string; date: string; caption: string | null; place: string | null; thumbUrl: string | null; url: string | null; memoryId: string | null };

/** At most three, most recent year first, exact day before a neighbouring one. A matched memory stands for its own photos. */
export function onThisDay(memories: OnThisDayMemory[], photos: OnThisDayPhoto[], today: string, limit = 3): OnThisDayItem[] {
  const items: OnThisDayItem[] = [];
  const shown = new Set<string>();
  for (const m of memories) {
    const yearsAgo = yearsAgoIfAnniversary(m.date, today);
    if (yearsAgo === null) continue;
    shown.add(m.id);
    items.push({ kind: "memory", id: m.id, date: m.date, yearsAgo, title: m.title || (m.body ?? "").replace(/[*_`#>]/g, "").trim().slice(0, 60) || tr("recap.aMemory"), place: m.place, thumbUrl: m.thumbUrl });
  }
  for (const p of photos) {
    if (p.memoryId && shown.has(p.memoryId)) continue;
    const yearsAgo = yearsAgoIfAnniversary(p.date, today);
    if (yearsAgo === null) continue;
    items.push({ kind: "photo", id: p.id, date: p.date, yearsAgo, title: p.caption || tr("recap.aPhoto"), place: p.place, thumbUrl: p.thumbUrl, url: p.url, caption: p.caption });
  }
  const offset = (date: string) => {
    const now = toDate(today)!;
    const d = toDate(date)!;
    return Math.abs(differenceInCalendarDays(d, new Date(d.getFullYear(), now.getMonth(), now.getDate())));
  };
  return items.sort((a, b) => a.yearsAgo - b.yearsAgo || offset(a.date) - offset(b.date)).slice(0, limit);
}

export function yearsAgoLabel(n: number) {
  return `${n} year${n === 1 ? "" : "s"} ago`;
}

/** Badge icons live in lib/badges; the slide looks them up by id. */
export const badgeIcon = (id: string) => BADGES.find((b) => b.id === id)?.icon ?? null;
