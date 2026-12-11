import { tr } from "@/lib/i18n";
/**
 * Achievement badges: the definitions, in one list. To add one, append an entry with a rule over `BadgeFacts`.
 * A rule returns a number (how far along you are). `tiers` are the targets: one target for a plain badge,
 * up to four for a tiered one (Bronze → Silver → Gold → Platinum). Only completed data counts
 * (lib/stats.ts), so dream and planned trips never unlock anything.
 */
import {
  Award,
  BookOpen,
  Castle,
  ChefHat,
  Building2,
  Cake,
  Calendar,
  CalendarCheck,
  Camera,
  Clock,
  Coffee,
  Coins,
  Compass,
  Flag,
  Footprints,
  Globe2,
  Handshake,
  Landmark,
  Leaf,
  LibraryBig,
  Map as MapIcon,
  Moon,
  PlaneTakeoff,
  MapPin,
  Mountain,
  PartyPopper,
  PiggyBank,
  Plane,
  Repeat,
  Rocket,
  Sandwich,
  Snowflake,
  Sun,
  Sunrise,
  Train,
  TreePine,
  Truck,
  User,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { continentOfCountry, isUnCountry, SEVEN_CONTINENTS, UN_COUNTRIES_BY_CONTINENT } from "@/lib/continents";
import { EARTH_CIRCUMFERENCE_KM, phaseOn, WORLD_COUNTRIES, type StatsModel, type YearFilter } from "@/lib/stats";
import { completeCapitalContinents } from "@/lib/collections";
import { CAPITAL_COUNTRIES } from "@/lib/collection-data";
import { triedBy } from "@/lib/food";
import { compareText, fmtNumber } from "@/lib/format";

export const BADGE_CATEGORIES = ["Countries", "Distance", "Time", "Cities & places", "Collections", "Food", "Money", "Memories"] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];

export const TIER_NAMES = ["Bronze", "Silver", "Gold", "Platinum"] as const;
export type TierName = (typeof TIER_NAMES)[number];

/** Categories and tiers are stable ids; these are their labels in the interface language. */
const CATEGORY_LABEL: Record<BadgeCategory, () => string> = {
  Countries: () => tr("achievements.groups.countries"),
  Distance: () => tr("achievements.groups.distance"),
  Time: () => tr("achievements.groups.time"),
  "Cities & places": () => tr("achievements.groups.citiesPlaces"),
  Collections: () => tr("achievements.groups.collections"),
  Food: () => tr("achievements.groups.food"),
  Money: () => tr("achievements.groups.money"),
  Memories: () => tr("achievements.groups.memories"),
};
export const badgeCategoryLabel = (c: BadgeCategory) => CATEGORY_LABEL[c]();
const TIER_LABEL: Record<TierName, () => string> = {
  Bronze: () => tr("achievements.tiers.bronze"),
  Silver: () => tr("achievements.tiers.silver"),
  Gold: () => tr("achievements.tiers.gold"),
  Platinum: () => tr("achievements.tiers.platinum"),
};
export const tierLabel = (t: string) => (t in TIER_LABEL ? TIER_LABEL[t as TierName]() : t);

/** Azerbaijan's land neighbours. */
export const NEIGHBOURS = ["GE", "AM", "TR", "IR", "RU"] as const;
export const MOON_KM = 384_400;
export const ARCTIC_CIRCLE_LAT = 66.5;
export const LONG_HAUL_KM = 5_000;
export const CHEAP_DAY = 50;

export type BadgeFacts = {
  trips: number;
  /** UN countries visited. */
  countries: number;
  continents: number;
  territories: number;
  /** Best share of one continent's UN countries, 0..100 (Antarctica has none). */
  bestContinentPct: number;
  neighbours: number;
  southernCity: boolean;
  arcticCity: boolean;
  antarctica: boolean;
  km: number;
  /** Completed flights: from the flight log when it has any, else the route's flight legs. */
  flights: number;
  /** Km flown, from the flight log (0 without one). */
  flownKm: number;
  /** Distinct airlines in the flight log. */
  airlines: number;
  /** A logged flight that departed between 00:00 and 04:59 local time. */
  nightFlight: boolean;
  longestLegKm: number;
  /** Widest spread of UTC offsets on one trip, in hours. */
  maxTimeZonesInTrip: number;
  trainLegs: number;
  overlandTrip: boolean;
  daysOnRoad: number;
  longestTripDays: number;
  weekendTrip: boolean;
  seasons: number;
  maxTripsInYear: number;
  birthdayTrip: boolean;
  newYearsEve: boolean;
  winterTrip: boolean;
  soloTrip: boolean;
  cities: number;
  /** Most distinct cities on one trip. */
  maxCitiesInTrip: number;
  places: number;
  museums: number;
  foodPlaces: number;
  naturePlaces: number;
  /** Most trips to the same country. */
  maxTripsToCountry: number;
  underBudget: boolean;
  cheapTrip: boolean;
  currencies: number;
  memories: number;
  photos: number;
  fullyPlannedTrip: boolean;
  /** UNESCO World Heritage sites marked Visited in Stats → Collections. */
  unescoSites: number;
  /** Capitals (one per UN country) marked Visited. */
  capitals: number;
  /** Continents whose every capital is Visited. */
  capitalContinents: number;
  /** Seven Wonders (and Giza) marked Visited. */
  wonders: number;
  /** Dishes marked Tried in the Food log. */
  dishes: number;
  /** Countries whose dishes I tried. */
  cuisines: number;
  /** Street food dishes tried. */
  streetFood: number;
};

export type BadgeDef = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  category: BadgeCategory;
  /** Targets in rising order; one for a plain badge, up to four tiers. */
  tiers: readonly number[];
  rule: (f: BadgeFacts) => number;
  /** How progress reads, "12 / 25" by default. */
  unit?: string;
};

const on = (b: boolean) => (b ? 1 : 0);
const once = [1] as const;

export const BADGES: BadgeDef[] = [
  // Countries & continents
  { id: "countries", get title() { return tr("achievements.badges.countryCollector.name"); }, get description() { return tr("achievements.badges.countryCollector.description"); }, icon: Flag, category: "Countries", tiers: [5, 10, 25, 50], rule: (f) => f.countries },
  { id: "countries-100", get title() { return tr("achievements.badges.countries100.name"); }, get description() { return tr("achievements.badges.countries100.description"); }, icon: Award, category: "Countries", tiers: [100], rule: (f) => f.countries },
  { id: "half-world", get title() { return tr("achievements.badges.halfWorld.name"); }, get description() { return tr("achievements.badges.halfWorld.description"); }, icon: Globe2, category: "Countries", tiers: [98], rule: (f) => f.countries },
  { id: "countries-195", get title() { return tr("achievements.badges.countries195.name"); }, get description() { return tr("achievements.badges.countries195.description"); }, icon: Globe2, category: "Countries", tiers: [WORLD_COUNTRIES], rule: (f) => f.countries },
  { id: "continents", get title() { return tr("achievements.badges.continentHopper.name"); }, get description() { return tr("achievements.badges.continentHopper.description"); }, icon: Compass, category: "Countries", tiers: [3, 5, 7], rule: (f) => f.continents },
  { id: "continent-master", get title() { return tr("achievements.badges.continentMaster.name"); }, get description() { return tr("achievements.badges.continentMaster.description"); }, icon: MapIcon, category: "Countries", tiers: [100], rule: (f) => Math.floor(f.bestContinentPct), unit: "%" },
  { id: "neighbours", get title() { return tr("achievements.badges.neighbours.name"); }, get description() { return tr("achievements.badges.neighbours.description"); }, icon: Handshake, category: "Countries", tiers: [NEIGHBOURS.length], rule: (f) => f.neighbours },
  { id: "territories-3", get title() { return tr("achievements.badges.territories.name"); }, get description() { return tr("achievements.badges.territories.description"); }, icon: MapPin, category: "Countries", tiers: [3], rule: (f) => f.territories },
  { id: "southern", get title() { return tr("achievements.badges.downUnder.name"); }, get description() { return tr("achievements.badges.downUnder.description"); }, icon: Sunrise, category: "Countries", tiers: once, rule: (f) => on(f.southernCity) },
  { id: "arctic", get title() { return tr("achievements.badges.arcticCircle.name"); }, get description() { return tr("achievements.badges.arcticCircle.description"); }, icon: Snowflake, category: "Countries", tiers: once, rule: (f) => on(f.arcticCity) },
  { id: "antarctica", get title() { return tr("enums.continent.antarctica"); }, get description() { return tr("achievements.badges.antarctica.description"); }, icon: Mountain, category: "Countries", tiers: once, rule: (f) => on(f.antarctica) },
  // Distance & flights
  { id: "distance", get title() { return tr("achievements.badges.longWayRound.name"); }, get description() { return tr("achievements.badges.longWayRound.description"); }, icon: Plane, category: "Distance", tiers: [10_000, EARTH_CIRCUMFERENCE_KM, 100_000, MOON_KM], rule: (f) => Math.round(f.km), unit: "km" },
  { id: "first-flight", get title() { return tr("achievements.badges.firstFlight.name"); }, get description() { return tr("achievements.badges.firstFlight.description"); }, icon: PlaneTakeoff, category: "Distance", tiers: once, rule: (f) => on(f.flights >= 1) },
  { id: "flights", get title() { return tr("achievements.badges.frequentFlyer.name"); }, get description() { return tr("achievements.badges.frequentFlyer.description"); }, icon: Plane, category: "Distance", tiers: [10, 50, 100], rule: (f) => f.flights },
  { id: "flown-100k", get title() { return tr("achievements.badges.skyMiles.name"); }, get description() { return tr("achievements.badges.skyMiles.description"); }, icon: Plane, category: "Distance", tiers: [100_000], rule: (f) => Math.round(f.flownKm), unit: "km" },
  { id: "airlines-5", get title() { return tr("achievements.badges.airlineSampler.name"); }, get description() { return tr("achievements.badges.airlineSampler.description"); }, icon: Plane, category: "Distance", tiers: [5], rule: (f) => f.airlines },
  { id: "night-flight", get title() { return tr("achievements.badges.redEye.name"); }, get description() { return tr("achievements.badges.redEye.description"); }, icon: Moon, category: "Distance", tiers: once, rule: (f) => on(f.nightFlight) },
  { id: "long-haul", get title() { return tr("achievements.badges.longHaul.name"); }, get description() { return tr("achievements.badges.longHaul.description"); }, icon: Rocket, category: "Distance", tiers: once, rule: (f) => on(f.longestLegKm > LONG_HAUL_KM) },
  { id: "time-zones", get title() { return tr("jetlag.card.title"); }, get description() { return tr("achievements.badges.jetLag.description"); }, icon: Clock, category: "Distance", tiers: [6], rule: (f) => f.maxTimeZonesInTrip },
  { id: "trains", get title() { return tr("achievements.badges.onTheRails.name"); }, get description() { return tr("achievements.badges.onTheRails.description"); }, icon: Train, category: "Distance", tiers: [5], rule: (f) => f.trainLegs },
  { id: "overland", get title() { return tr("achievements.badges.overland.name"); }, get description() { return tr("achievements.badges.overland.description"); }, icon: Truck, category: "Distance", tiers: once, rule: (f) => on(f.overlandTrip) },
  // Time
  { id: "first-trip", get title() { return tr("achievements.badges.firstTrip.name"); }, get description() { return tr("achievements.badges.firstTrip.description"); }, icon: Rocket, category: "Time", tiers: once, rule: (f) => f.trips },
  { id: "days", get title() { return tr("achievements.badges.onTheRoad.name"); }, get description() { return tr("achievements.badges.onTheRoad.description"); }, icon: Calendar, category: "Time", tiers: [30, 100, 365], rule: (f) => f.daysOnRoad, unit: "days" },
  { id: "long-trip", get title() { return tr("achievements.badges.longTrip.name"); }, get description() { return tr("achievements.badges.longTrip.description"); }, icon: Footprints, category: "Time", tiers: [22], rule: (f) => f.longestTripDays, unit: "days" },
  { id: "weekend", get title() { return tr("achievements.badges.weekender.name"); }, get description() { return tr("achievements.badges.weekender.description"); }, icon: Sun, category: "Time", tiers: once, rule: (f) => on(f.weekendTrip) },
  { id: "seasons", get title() { return tr("achievements.badges.fourSeasons.name"); }, get description() { return tr("achievements.badges.fourSeasons.description"); }, icon: Leaf, category: "Time", tiers: [4], rule: (f) => f.seasons },
  { id: "three-in-year", get title() { return tr("achievements.badges.busyYear.name"); }, get description() { return tr("achievements.badges.busyYear.description"); }, icon: Repeat, category: "Time", tiers: [3], rule: (f) => f.maxTripsInYear },
  { id: "birthday", get title() { return tr("achievements.badges.birthdayTrip.name"); }, get description() { return tr("achievements.badges.birthdayTrip.description"); }, icon: Cake, category: "Time", tiers: once, rule: (f) => on(f.birthdayTrip) },
  { id: "new-years-eve", get title() { return tr("achievements.badges.newYearAbroad.name"); }, get description() { return tr("achievements.badges.newYearAbroad.description"); }, icon: PartyPopper, category: "Time", tiers: once, rule: (f) => on(f.newYearsEve) },
  { id: "winter", get title() { return tr("achievements.badges.winterTrip.name"); }, get description() { return tr("achievements.badges.winterTrip.description"); }, icon: Snowflake, category: "Time", tiers: once, rule: (f) => on(f.winterTrip) },
  { id: "solo", get title() { return tr("achievements.badges.solo.name"); }, get description() { return tr("lib.badges.finishTripMarkedTravellingSolo"); }, icon: User, category: "Time", tiers: once, rule: (f) => on(f.soloTrip) },
  // Cities & places
  { id: "cities", get title() { return tr("achievements.badges.cityHopper.name"); }, get description() { return tr("achievements.badges.cityHopper.description"); }, icon: Building2, category: "Cities & places", tiers: [25, 100], rule: (f) => f.cities },
  { id: "cities-in-trip", get title() { return tr("achievements.badges.grandTour.name"); }, get description() { return tr("achievements.badges.grandTour.description"); }, icon: Building2, category: "Cities & places", tiers: [5, 10], rule: (f) => f.maxCitiesInTrip },
  { id: "places-50", get title() { return tr("achievements.badges.sightseer.name"); }, get description() { return tr("achievements.badges.sightseer.description"); }, icon: MapPin, category: "Cities & places", tiers: [50], rule: (f) => f.places },
  { id: "museums-10", get title() { return tr("achievements.badges.museumBuff.name"); }, get description() { return tr("achievements.badges.museumBuff.description"); }, icon: Landmark, category: "Cities & places", tiers: [10], rule: (f) => f.museums },
  { id: "foodie-25", get title() { return tr("achievements.badges.foodie.name"); }, get description() { return tr("achievements.badges.foodie.description"); }, icon: Coffee, category: "Cities & places", tiers: [25], rule: (f) => f.foodPlaces },
  { id: "nature-10", get title() { return tr("achievements.badges.intoTheWild.name"); }, get description() { return tr("achievements.badges.intoTheWild.description"); }, icon: TreePine, category: "Cities & places", tiers: [10], rule: (f) => f.naturePlaces },
  // Collections (Stats → Collections): only items I marked Visited count.
  { id: "unesco", get title() { return tr("achievements.badges.worldHeritage.name"); }, get description() { return tr("achievements.badges.worldHeritage.description"); }, icon: Landmark, category: "Collections", tiers: [5, 25, 100], rule: (f) => f.unescoSites },
  { id: "capitals-10", get title() { return tr("achievements.badges.capitalHopper.name"); }, get description() { return tr("achievements.badges.capitalHopper.description"); }, icon: Building2, category: "Collections", tiers: [10], rule: (f) => f.capitals },
  { id: "capital-continent", get title() { return tr("achievements.badges.capitalSweep.name"); }, get description() { return tr("achievements.badges.capitalSweep.description"); }, icon: LibraryBig, category: "Collections", tiers: once, rule: (f) => on(f.capitalContinents > 0) },
  { id: "wonders-3", get title() { return tr("achievements.badges.wonderSeeker.name"); }, get description() { return tr("achievements.badges.wonderSeeker.description"); }, icon: Castle, category: "Collections", tiers: [3], rule: (f) => f.wonders },

  // Food (the Food log): only dishes marked Tried count, dated by the day I tried them.
  { id: "dishes", get title() { return tr("achievements.badges.taster.name"); }, get description() { return tr("achievements.badges.taster.description"); }, icon: UtensilsCrossed, category: "Food", tiers: [10, 50], rule: (f) => f.dishes },
  { id: "cuisines-5", get title() { return tr("achievements.badges.worldPalate.name"); }, get description() { return tr("achievements.badges.worldPalate.description"); }, icon: ChefHat, category: "Food", tiers: [5], rule: (f) => f.cuisines },
  { id: "street-food-10", get title() { return tr("achievements.badges.streetFoodLover.name"); }, get description() { return tr("achievements.badges.streetFoodLover.description"); }, icon: Sandwich, category: "Food", tiers: [10], rule: (f) => f.streetFood },
  { id: "same-country-3", get title() { return tr("achievements.badges.regular.name"); }, get description() { return tr("achievements.badges.regular.description"); }, icon: Repeat, category: "Cities & places", tiers: [3], rule: (f) => f.maxTripsToCountry },
  // Money
  { id: "under-budget", get title() { return tr("achievements.badges.underBudget.name"); }, get description() { return tr("achievements.badges.underBudget.description"); }, icon: PiggyBank, category: "Money", tiers: once, rule: (f) => on(f.underBudget) },
  { id: "cheap-trip", get title() { return tr("achievements.badges.shoestring.name"); }, get description() { return tr("achievements.badges.shoestring.description"); }, icon: Wallet, category: "Money", tiers: once, rule: (f) => on(f.cheapTrip) },
  { id: "currencies-5", get title() { return tr("achievements.badges.moneyChanger.name"); }, get description() { return tr("achievements.badges.moneyChanger.description"); }, icon: Coins, category: "Money", tiers: [5], rule: (f) => f.currencies },
  // Memories & planning
  { id: "memories", get title() { return tr("achievements.badges.storyteller.name"); }, get description() { return tr("achievements.badges.storyteller.description"); }, icon: BookOpen, category: "Memories", tiers: [1, 25], rule: (f) => f.memories },
  { id: "photos-100", get title() { return tr("achievements.badges.shutterbug.name"); }, get description() { return tr("achievements.badges.shutterbug.description"); }, icon: Camera, category: "Memories", tiers: [100], rule: (f) => f.photos },
  { id: "fully-planned", get title() { return tr("achievements.badges.planner.name"); }, get description() { return tr("achievements.badges.planner.description"); }, icon: CalendarCheck, category: "Memories", tiers: once, rule: (f) => on(f.fullyPlannedTrip) },
];

/** Not in the starter set, but handy as a fallback icon for custom badges. */
export const BADGE_FALLBACK_ICON = Footprints;

const SEASON: Record<string, number> = { "12": 0, "01": 0, "02": 0, "03": 1, "04": 1, "05": 1, "06": 2, "07": 2, "08": 2, "09": 3, "10": 3, "11": 3 };

const groupSets = <K, V>(pairs: [K, V][]) => {
  const out = new Map<K, Set<V>>();
  for (const [k, v] of pairs) (out.get(k) ?? out.set(k, new Set()).get(k)!).add(v);
  return out;
};

/**
 * The facts for the completed part of the given trips, up to `cutoff` (inclusive). Collection visits count up
 * to `collectionCutoff`, the cutoff unless the replay asks for an earlier day.
 */
export function badgeFacts(m: StatsModel, tripIds: ReadonlySet<string>, cutoff: string, collectionCutoff: string = cutoff): BadgeFacts {
  const today = m.input.today;
  const okDate = (d: string | null) => !d || d <= cutoff;
  const own = <T extends { tripId: string; phase: string }>(rows: T[], dateOf: (r: T) => string | null) => rows.filter((r) => tripIds.has(r.tripId) && r.phase === "completed" && okDate(dateOf(r)));
  const stays = own(m.stays, (s) => s.arrive);
  const codes = new Set(stays.map((s) => s.code));
  const cities = own(m.cities, (c) => c.arrive);
  const cityIds = new Set(cities.map((c) => c.id));
  const places = m.places.filter((p) => cityIds.has(p.cityId) && p.phase === "completed");
  const legs = own(m.legs, (l) => l.date);
  const expenses = own(m.expenses, (e) => e.date).filter((e) => e.kind === "actual");
  // The flight log: completed flights of these trips, and those without a trip, up to the cutoff.
  const log = (m.input.flights ?? []).filter((x) => x.status === "completed" && x.date <= cutoff && (x.tripId ? tripIds.has(x.tripId) : true));
  const hasLog = (m.input.flights ?? []).length > 0;

  // Completed days, per trip and all together.
  const doneDays = new Map<string, string[]>();
  for (const id of tripIds) doneDays.set(id, (m.tripDays.get(id) ?? []).filter((d) => d <= cutoff && phaseOn(m.phaseOf.get(id)!, d, today) === "completed"));
  const days = new Set([...doneDays.values()].flat());
  /** Trips that are over, and over by the cutoff: whole-trip badges look only at these. */
  const finished = m.trips.filter((t) => tripIds.has(t.id) && m.phaseOf.get(t.id) === "completed" && (!t.end || t.end <= cutoff));

  const continentPct = SEVEN_CONTINENTS.filter((c) => UN_COUNTRIES_BY_CONTINENT[c].length).map((c) => {
    const all = UN_COUNTRIES_BY_CONTINENT[c];
    return (all.filter((x) => codes.has(x)).length / all.length) * 100;
  });

  const offsets = new Map<string, number[]>();
  for (const l of legs) for (const o of [l.fromOffset, l.toOffset]) if (o != null) (offsets.get(l.tripId) ?? offsets.set(l.tripId, []).get(l.tripId)!).push(o);
  const legTrips = groupSets(m.legs.filter((l) => tripIds.has(l.tripId)).map((l) => [l.tripId, l.mode ?? ""]));

  const tripsPerYear = groupSets([...doneDays].flatMap(([id, ds]) => ds.map((d) => [d.slice(0, 4), id] as [string, string])));
  const tripsPerCountry = groupSets(stays.map((s) => [s.code, s.tripId]));
  const citiesPerTrip = groupSets(cities.map((c) => [c.tripId, `${c.name.trim().toLowerCase()}|${c.code}`]));
  const spendPerTrip = new Map<string, number>();
  for (const e of expenses) spendPerTrip.set(e.tripId, (spendPerTrip.get(e.tripId) ?? 0) + e.amount);

  const birthday = m.input.birthDate?.slice(5, 10) ?? null;
  const memories = (m.input.memories ?? []).filter((x) => tripIds.has(x.tripId) && x.date <= cutoff);
  const planned = new Set((m.input.itinerary ?? []).filter((d) => d.items > 0 && d.date).map((d) => `${d.tripId}|${d.date}`));
  const category = (c: string[]) => places.filter((p) => p.category && c.includes(p.category)).length;
  const uniquePlaces = new Set(places.map((p) => `${p.name.trim().toLowerCase()}|${p.code}`));
  const visits = (m.input.collectionVisits ?? []).filter((v) => v.date <= collectionCutoff);
  const visitCount = (c: string) => new Set(visits.filter((v) => v.collection === c).map((v) => v.key)).size;
  const capitalCountries = new Set(visits.filter((v) => v.collection === "capitals" && v.country).map((v) => v.country!));
  const tried = triedBy(m.input.food ?? [], collectionCutoff);

  return {
    trips: tripIds.size,
    countries: [...codes].filter(isUnCountry).length,
    continents: new Set([...codes].map(continentOfCountry).filter(Boolean)).size,
    territories: [...codes].filter((c) => !isUnCountry(c)).length,
    bestContinentPct: Math.max(0, ...continentPct),
    neighbours: NEIGHBOURS.filter((c) => codes.has(c)).length,
    southernCity: cities.some((c) => c.lat != null && c.lat < 0),
    arcticCity: cities.some((c) => c.lat != null && c.lat > ARCTIC_CIRCLE_LAT),
    antarctica: [...codes].some((c) => continentOfCountry(c) === "Antarctica") || cities.some((c) => c.lat != null && c.lat < -60),
    km: legs.reduce((s, l) => s + (l.km ?? 0), 0),
    flights: hasLog ? log.length : legs.filter((l) => l.mode === "flight").length,
    flownKm: log.reduce((sum, x) => sum + (x.km ?? 0), 0),
    airlines: new Set(log.map((x) => x.airline).filter(Boolean)).size,
    nightFlight: log.some((x) => x.night),
    longestLegKm: Math.max(0, ...legs.map((l) => l.km ?? 0)),
    maxTimeZonesInTrip: Math.max(0, ...[...offsets.values()].map((o) => Math.round((Math.max(...o) - Math.min(...o)) / 60))),
    trainLegs: legs.filter((l) => l.mode === "train").length,
    overlandTrip: finished.some((t) => legTrips.has(t.id) && !legTrips.get(t.id)!.has("flight")),
    daysOnRoad: days.size,
    longestTripDays: Math.max(0, ...[...doneDays.values()].map((d) => d.length)),
    weekendTrip: finished.some((t) => {
      const n = (m.tripDays.get(t.id) ?? []).length;
      return n >= 1 && n <= 3;
    }),
    seasons: new Set([...days].map((d) => SEASON[d.slice(5, 7)])).size,
    maxTripsInYear: Math.max(0, ...[...tripsPerYear.values()].map((s) => s.size)),
    birthdayTrip: birthday !== null && [...days].some((d) => d.slice(5, 10) === birthday),
    newYearsEve: [...days].some((d) => d.slice(5, 10) === "12-31"),
    winterTrip: [...days].some((d) => ["12", "01", "02"].includes(d.slice(5, 7))),
    soloTrip: m.trips.some((t) => tripIds.has(t.id) && t.travellers === 1),
    cities: new Set(cities.map((c) => `${c.name.trim().toLowerCase()}|${c.code}`)).size,
    maxCitiesInTrip: Math.max(0, ...[...citiesPerTrip.values()].map((s) => s.size)),
    places: uniquePlaces.size,
    museums: category(["museum"]),
    foodPlaces: category(["food", "cafe"]),
    naturePlaces: category(["nature"]),
    maxTripsToCountry: Math.max(0, ...[...tripsPerCountry.values()].map((s) => s.size)),
    underBudget: finished.some((t) => t.budget != null && t.budget > 0 && (spendPerTrip.get(t.id) ?? 0) > 0 && spendPerTrip.get(t.id)! < t.budget),
    cheapTrip: finished.some((t) => {
      const spent = spendPerTrip.get(t.id) ?? 0;
      const n = doneDays.get(t.id)?.length ?? 0;
      return spent > 0 && n > 0 && spent / n < CHEAP_DAY;
    }),
    currencies: new Set(expenses.map((e) => e.currency).filter(Boolean)).size,
    memories: memories.length,
    photos: memories.reduce((s, x) => s + x.photos, 0),
    fullyPlannedTrip: finished.some((t) => {
      const ds = m.tripDays.get(t.id) ?? [];
      return ds.length > 0 && ds.every((d) => planned.has(`${t.id}|${d}`));
    }),
    unescoSites: visitCount("unesco"),
    capitals: capitalCountries.size,
    capitalContinents: completeCapitalContinents(capitalCountries, CAPITAL_COUNTRIES).length,
    wonders: visitCount("wonders"),
    dishes: tried.length,
    cuisines: new Set(tried.map((d) => d.code)).size,
    streetFood: tried.filter((d) => d.category === "street_food").length,
  };
}

export type BadgeState = {
  def: BadgeDef;
  /** The date the first tier was reached, null while locked. */
  earned: string | null;
  /** Tiers reached, 0..tiers.length. */
  tier: number;
  /** When each tier was reached. */
  tierDates: (string | null)[];
  value: number;
  /** The next target, null when every tier is done. */
  next: number | null;
  /** 0..1 towards the next target; 1 when complete. */
  progress: number;
};

/** Badges dated by their own events (a visit, a dish tried), not by the end of a trip. */
const DATED_CATEGORIES: ReadonlySet<BadgeCategory> = new Set(["Collections", "Food"]);

export const tierName = (def: BadgeDef, tier: number): TierName | null => (def.tiers.length > 1 && tier > 0 ? TIER_NAMES[tier - 1]! : null);

/** "12 / 25 km", "40% / 100%". */
export function progressLabel(b: Pick<BadgeState, "def" | "value" | "next">) {
  const n = (x: number) => fmtNumber(x, 0);
  const target = b.next ?? b.def.tiers.at(-1)!;
  if (b.def.unit === "%") return `${n(Math.min(b.value, target))}% / ${n(target)}%`;
  return `${n(Math.min(b.value, target))} / ${n(target)}${b.def.unit ? ` ${b.def.unit}` : ""}`;
}

/**
 * Every badge as of the end of the year (or today for "All time"), with the date each tier was earned: the day
 * the trip that unlocked it ended. Trips are replayed in the order they finished.
 */
export function badgeStates(m: StatsModel, year: YearFilter, defs: BadgeDef[] = BADGES): BadgeState[] {
  const today = m.input.today;
  const cutoff = year === "all" || `${year}-12-31` > today ? today : `${year}-12-31`;
  const finished = m.trips
    .map((t) => {
      const p = m.phaseOf.get(t.id);
      const done = (m.tripDays.get(t.id) ?? []).filter((d) => d <= today);
      const at = p === "completed" ? (t.end ?? done.at(-1) ?? "") : p === "ongoing" ? today : null;
      return at === null ? null : { id: t.id, at };
    })
    .filter((x): x is { id: string; at: string } => x !== null && x.at <= cutoff)
    .sort((a, b) => a.at.localeCompare(b.at));
  const dates = new Map(defs.map((d) => [d.id, d.tiers.map(() => null as string | null)]));
  const ids = new Set<string>();
  for (const t of finished) {
    ids.add(t.id);
    const f = badgeFacts(m, ids, cutoff);
    for (const d of defs) {
      // Collection visits and tried dishes aren't tied to a trip's end: they are dated below.
      if (DATED_CATEGORIES.has(d.category)) continue;
      const ds = dates.get(d.id)!;
      if (ds.every(Boolean)) continue;
      const v = d.rule(f);
      d.tiers.forEach((target, i) => {
        if (!ds[i] && v >= target) ds[i] = t.at || cutoff;
      });
    }
  }
  // Collection and Food badges are dated by the visit or the dish that reached each tier.
  const collectionDefs = defs.filter((d) => DATED_CATEGORIES.has(d.category));
  const visitDates = [...new Set([...(m.input.collectionVisits ?? []).map((v) => v.date), ...(m.input.food ?? []).flatMap((d) => (d.status === "tried" && d.date ? [d.date] : []))].filter((d) => d <= cutoff))].sort();
  for (const day of visitDates) {
    const f = badgeFacts(m, ids, cutoff, day);
    for (const d of collectionDefs) {
      const ds = dates.get(d.id)!;
      const v = d.rule(f);
      d.tiers.forEach((target, i) => {
        if (!ds[i] && v >= target) ds[i] = day;
      });
    }
  }
  const final = badgeFacts(m, ids, cutoff);
  // Flights without a trip count without a finished trip: a tier they reach is dated by the cutoff.
  for (const d of defs) {
    const ds = dates.get(d.id)!;
    const v = d.rule(final);
    d.tiers.forEach((target, i) => {
      if (!ds[i] && v >= target) ds[i] = cutoff;
    });
  }
  return defs.map((def) => {
    const tierDates = dates.get(def.id)!;
    const value = def.rule(final);
    const tier = tierDates.filter(Boolean).length;
    const next = def.tiers[tier] ?? null;
    const prev = tier ? def.tiers[tier - 1]! : 0;
    const progress = next === null ? 1 : Math.max(0, Math.min(1, (value - prev) / (next - prev)));
    return { def, earned: tierDates[0] ?? null, tier, tierDates, value, next, progress };
  });
}

/** Locked or unfinished badges first by how close they are, complete ones last. */
export function sortByProgress(badges: BadgeState[]): BadgeState[] {
  return [...badges].sort((a, b) => Number(a.next === null) - Number(b.next === null) || b.progress - a.progress || compareText(a.def.title, b.def.title));
}

/** The badges closest to their next tier. */
export function closestBadges(badges: BadgeState[], n = 6): BadgeState[] {
  return sortByProgress(badges.filter((b) => b.next !== null)).slice(0, n);
}

export type BadgeEvent = { def: BadgeDef; tier: number; tierName: TierName | null; date: string };

/** Every tier reached, newest first. */
export function recentlyEarned(badges: BadgeState[], n = 6): BadgeEvent[] {
  return badges
    .flatMap((b) => b.tierDates.flatMap((date, i) => (date ? [{ def: b.def, tier: i + 1, tierName: tierName(b.def, i + 1), date }] : [])))
    .sort((a, b) => b.date.localeCompare(a.date) || b.tier - a.tier)
    .slice(0, n);
}
