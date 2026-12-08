/**
 * Achievement badges: the definitions, in one list. To add one, append an entry with a rule over `BadgeFacts`.
 * A rule returns how far along you are (`value`) and what it takes (`target`); the badge is earned at
 * value >= target. Only completed data counts (lib/stats.ts), so dream and planned trips never unlock anything.
 */
import { Award, Calendar, Footprints, Globe2, Mountain, Plane, Rocket, Snowflake, Building2, Flag, User } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { continentOfCountry, isUnCountry } from "@/lib/continents";
import { phaseOn, type StatsModel, type YearFilter } from "@/lib/stats";

export type BadgeFacts = {
  trips: number;
  /** UN countries visited. */
  countries: number;
  continents: number;
  km: number;
  daysOnRoad: number;
  winterTrip: boolean;
  soloTrip: boolean;
  /** Most distinct cities on one trip. */
  maxCitiesInTrip: number;
};

export type BadgeDef = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  rule: (f: BadgeFacts) => { value: number; target: number };
};

const count = (value: number, target: number) => ({ value: Math.min(value, target), target });
const flag = (on: boolean) => ({ value: on ? 1 : 0, target: 1 });

export const BADGES: BadgeDef[] = [
  { id: "first-trip", title: "First trip", description: "Finish your first trip.", icon: Rocket, rule: (f) => count(f.trips, 1) },
  { id: "countries-5", title: "5 countries", description: "Visit 5 countries.", icon: Flag, rule: (f) => count(f.countries, 5) },
  { id: "countries-10", title: "10 countries", description: "Visit 10 countries.", icon: Flag, rule: (f) => count(f.countries, 10) },
  { id: "countries-25", title: "25 countries", description: "Visit 25 countries.", icon: Award, rule: (f) => count(f.countries, 25) },
  { id: "countries-50", title: "50 countries", description: "Visit 50 countries.", icon: Award, rule: (f) => count(f.countries, 50) },
  { id: "continents-7", title: "All 7 continents", description: "Set foot on every continent, Antarctica included.", icon: Globe2, rule: (f) => count(f.continents, 7) },
  { id: "km-10k", title: "10,000 km", description: "Travel 10,000 km.", icon: Plane, rule: (f) => count(Math.round(f.km), 10_000) },
  { id: "km-100k", title: "100,000 km", description: "Travel 100,000 km, two and a half times around the Earth.", icon: Mountain, rule: (f) => count(Math.round(f.km), 100_000) },
  { id: "winter", title: "First winter trip", description: "Travel in December, January or February.", icon: Snowflake, rule: (f) => flag(f.winterTrip) },
  { id: "solo", title: "Solo traveller", description: "Finish a trip marked \"Travelling solo\".", icon: User, rule: (f) => flag(f.soloTrip) },
  { id: "days-30", title: "30 days on the road", description: "Spend 30 days travelling.", icon: Calendar, rule: (f) => count(f.daysOnRoad, 30) },
  { id: "cities-5", title: "5 cities in one trip", description: "Visit 5 cities on a single trip.", icon: Building2, rule: (f) => count(f.maxCitiesInTrip, 5) },
];

/** Not in the starter set, but handy as a fallback icon for custom badges. */
export const BADGE_FALLBACK_ICON = Footprints;

/** The facts for the completed part of the given trips, up to `cutoff` (inclusive). */
export function badgeFacts(m: StatsModel, tripIds: ReadonlySet<string>, cutoff: string): BadgeFacts {
  const today = m.input.today;
  const okDate = (d: string | null) => !d || d <= cutoff;
  const stays = m.stays.filter((s) => tripIds.has(s.tripId) && s.phase === "completed" && okDate(s.arrive));
  const codes = new Set(stays.map((s) => s.code));
  const days: string[] = [];
  for (const id of tripIds) for (const d of m.tripDays.get(id) ?? []) if (d <= cutoff && phaseOn(m.phaseOf.get(id)!, d, today) === "completed") days.push(d);
  const cityCount = new Map<string, Set<string>>();
  for (const c of m.cities) {
    if (!tripIds.has(c.tripId) || c.phase !== "completed" || !okDate(c.arrive)) continue;
    (cityCount.get(c.tripId) ?? cityCount.set(c.tripId, new Set()).get(c.tripId)!).add(`${c.name.toLowerCase()}|${c.code}`);
  }
  return {
    trips: tripIds.size,
    countries: [...codes].filter(isUnCountry).length,
    continents: new Set([...codes].map(continentOfCountry).filter(Boolean)).size,
    km: m.legs.filter((l) => tripIds.has(l.tripId) && l.phase === "completed" && okDate(l.date)).reduce((s, l) => s + (l.km ?? 0), 0),
    daysOnRoad: new Set(days).size,
    winterTrip: days.some((d) => ["12", "01", "02"].includes(d.slice(5, 7))),
    soloTrip: m.trips.some((t) => tripIds.has(t.id) && t.travellers === 1),
    maxCitiesInTrip: Math.max(0, ...[...cityCount.values()].map((s) => s.size)),
  };
}

export type BadgeState = { def: BadgeDef; earned: string | null; value: number; target: number };

/**
 * Every badge as of the end of the year (or today for "All time"), with the date it was earned: the day the
 * trip that unlocked it ended. Trips are replayed in the order they finished.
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
  const earned = new Map<string, string>();
  const ids = new Set<string>();
  for (const t of finished) {
    ids.add(t.id);
    const f = badgeFacts(m, ids, cutoff);
    for (const d of defs) {
      if (earned.has(d.id)) continue;
      const r = d.rule(f);
      if (r.value >= r.target) earned.set(d.id, t.at || cutoff);
    }
  }
  const final = badgeFacts(m, ids, cutoff);
  return defs.map((def) => ({ def, earned: earned.get(def.id) ?? null, ...def.rule(final) }));
}
