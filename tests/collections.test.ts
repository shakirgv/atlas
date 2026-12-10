import { describe, expect, it } from "vitest";
import unescoRows from "@/data/unesco-sites.json";
import { BADGES, badgeFacts, badgeStates } from "@/lib/badges";
import { CAPITALS, CAPITAL_COUNTRIES } from "@/lib/collection-data";
import {
  acceptedFields,
  completeCapitalContinents,
  filterStates,
  isCapitalCity,
  isNear,
  itemsNear,
  itemStates,
  matchRadiusKm,
  progressOf,
  suggestionsOf,
  unescoItems,
  WONDERS,
  type BuiltinItem,
  type Evidence,
  type EvidencePlace,
  type StoredItem,
  type UnescoRow,
} from "@/lib/collections";
import { UN_COUNTRIES_BY_CONTINENT } from "@/lib/continents";
import { buildModel, type StatsInput } from "@/lib/stats";

const UNESCO = unescoItems(unescoRows as unknown as UnescoRow[]);
const KREMLIN = UNESCO.find((s) => s.name === "Kremlin and Red Square")!;
const MOSCOW = CAPITALS.find((c) => c.name === "Moscow")!;

/** Red Square's own pin, as the place dialog would store it. */
const RED_SQUARE = { lat: 55.7539, lng: 37.6208 };

const site = (over: Partial<BuiltinItem> = {}): BuiltinItem => ({ key: "Q1", name: "Site", countries: ["FR"], lat: 48.8584, lng: 2.2945, radiusKm: 0, ...over });
const place = (over: Partial<EvidencePlace> = {}): EvidencePlace => ({ id: "p1", name: "Place", lat: null, lng: null, visited: false, planned: false, tripId: "t1", date: "2027-05-01", ...over });
const noEvidence = (): Evidence => ({ places: [], memories: [], cities: [] });
const stored = (key: string, over: Partial<StoredItem> = {}): StoredItem => ({ item_key: key, status: null, visited_on: null, place_id: null, memory_id: null, trip_id: null, note: null, dismissed_at: null, ...over });

describe("the Wikidata snapshot", () => {
  it("has the World Heritage List and the capitals", () => {
    expect(UNESCO.length).toBeGreaterThan(1100);
    expect(UNESCO.every((s) => s.countries.length > 0 && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180)).toBe(true);
    expect(new Set(UNESCO.map((s) => s.type))).toEqual(new Set(["cultural", "natural", "mixed"]));
    expect(KREMLIN).toMatchObject({ countries: ["RU"], type: "cultural", year: 1990 });
    expect(MOSCOW.countries).toEqual(["RU"]);
    // Only UN countries count, and nearly all of them have a capital.
    expect(CAPITAL_COUNTRIES.length).toBeGreaterThan(185);
  });
});

describe("UNESCO proximity", () => {
  it("matches within 2 km and not beyond", () => {
    const s = site();
    expect(isNear(s, { lat: 48.8584, lng: 2.2945 })).toBe(true);
    // ~1.5 km north
    expect(isNear(s, { lat: 48.872, lng: 2.2945 })).toBe(true);
    // ~2.5 km north
    expect(isNear(s, { lat: 48.881, lng: 2.2945 })).toBe(false);
    expect(isNear(s, { lat: null, lng: null })).toBe(false);
  });

  it("uses the site's own radius when Wikidata gives an area, between 2 and 15 km", () => {
    expect(matchRadiusKm({ radiusKm: 0 })).toBe(2);
    expect(matchRadiusKm({ radiusKm: 1.2 })).toBe(2);
    expect(matchRadiusKm({ radiusKm: 6 })).toBe(6);
    expect(matchRadiusKm({ radiusKm: 400 })).toBe(15);
    const park = site({ radiusKm: 6 });
    // ~5 km north: inside the park's radius, outside the 2 km default.
    expect(isNear(park, { lat: 48.9034, lng: 2.2945 })).toBe(true);
    expect(isNear(site(), { lat: 48.9034, lng: 2.2945 })).toBe(false);
  });

  it("finds Red Square at the Kremlin site, nearest first", () => {
    const near = itemsNear(UNESCO, RED_SQUARE);
    expect(near[0]?.name).toBe("Kremlin and Red Square");
    // The Maiden Tower is inside Baku's Old City; the city centre, ~4 km away, is not.
    expect(itemsNear(UNESCO, { lat: 40.3661, lng: 49.8372 }).map((s) => s.key)).toEqual(["Q29901643"]);
    expect(itemsNear(UNESCO, { lat: 40.4093, lng: 49.8671 })).toEqual([]);
  });
});

describe("capital matching", () => {
  it("matches by Wikidata id, or by name and country with accents and case ignored", () => {
    const bogota = { key: "Q2841", name: "Bogotá", countries: ["CO"] };
    expect(isCapitalCity(bogota, { name: "bogota", code: "CO" })).toBe(true);
    expect(isCapitalCity(bogota, { name: "Bogota", code: "co" })).toBe(true);
    expect(isCapitalCity(bogota, { name: "Bogota", code: "US" })).toBe(false);
    expect(isCapitalCity(bogota, { name: "Santa Fe de Bogotá", code: "CO", wikidataId: "Q2841" })).toBe(true);
    expect(isCapitalCity(MOSCOW, { name: "Moscow", code: "RU" })).toBe(true);
    expect(isCapitalCity(MOSCOW, { name: "Saint Petersburg", code: "RU" })).toBe(false);
  });

  it("marks a planned trip's capital as Planned and suggests a visited one", () => {
    const ev: Evidence = {
      ...noEvidence(),
      cities: [
        { id: "c1", name: "Moscow", code: "RU", lat: 55.75, lng: 37.62, phase: "planned", tripId: "t1", date: "2027-05-01" },
        { id: "c2", name: "Paris", code: "FR", lat: 48.85, lng: 2.35, phase: "completed", tripId: "t0", date: "2025-06-01" },
      ],
    };
    const states = itemStates("capitals", CAPITALS, [], ev);
    const moscow = states.find((s) => s.item.name === "Moscow")!;
    expect(moscow).toMatchObject({ status: "planned", derived: true, suggestion: null });
    expect(moscow.plannedBy?.name).toBe("Moscow");
    const paris = states.find((s) => s.item.name === "Paris")!;
    expect(paris.status).toBeNull();
    expect(paris.suggestion).toMatchObject({ kind: "city", id: "c2", date: "2025-06-01" });
  });
});

describe("item states", () => {
  it("shows the Kremlin as Planned from a planned Red Square, and asks only once Red Square is visited", () => {
    const planned: Evidence = { ...noEvidence(), places: [place({ id: "rs", name: "Red Square", ...RED_SQUARE, planned: true })] };
    let k = itemStates("unesco", UNESCO, [], planned).find((s) => s.item.key === KREMLIN.key)!;
    expect(k).toMatchObject({ status: "planned", derived: true, suggestion: null });
    expect(k.plannedBy?.name).toBe("Red Square");

    const visited: Evidence = { ...noEvidence(), places: [place({ id: "rs", name: "Red Square", ...RED_SQUARE, visited: true, planned: true })] };
    k = itemStates("unesco", UNESCO, [], visited).find((s) => s.item.key === KREMLIN.key)!;
    // Visited is never silent: still no status, but a suggestion.
    expect(k.status).toBeNull();
    expect(k.suggestion).toMatchObject({ kind: "place", id: "rs", name: "Red Square" });
  });

  it("a memory with coordinates suggests too; my answer wins", () => {
    const ev: Evidence = { ...noEvidence(), memories: [{ id: "m1", title: "Eiffel at night", date: "2025-06-03", lat: 48.858, lng: 2.294, tripId: "t0" }] };
    const items = [site()];
    expect(itemStates("unesco", items, [], ev)[0]!.suggestion).toMatchObject({ kind: "memory", id: "m1", date: "2025-06-03" });
    expect(itemStates("unesco", items, [stored("Q1", { dismissed_at: "2026-01-01T00:00:00Z" })], ev)[0]!.suggestion).toBeNull();
    const yes = itemStates("unesco", items, [stored("Q1", { status: "visited" })], ev)[0]!;
    expect(yes).toMatchObject({ status: "visited", derived: false, suggestion: null });
  });

  it("a stored status overrides derived Planned", () => {
    const ev: Evidence = { ...noEvidence(), places: [place({ lat: 48.8584, lng: 2.2945, planned: true })] };
    const s = itemStates("unesco", [site()], [stored("Q1", { status: "wishlist" })], ev)[0]!;
    expect(s).toMatchObject({ status: "wishlist", derived: false, plannedBy: null });
  });

  it("an unplanned, unvisited place nearby changes nothing", () => {
    const ev: Evidence = { ...noEvidence(), places: [place({ lat: 48.8584, lng: 2.2945 })] };
    expect(itemStates("unesco", [site()], [], ev)[0]).toMatchObject({ status: null, suggestion: null });
  });

  it("counts progress, lists suggestions oldest first, and Yes stores the evidence", () => {
    const items = [site({ key: "A", name: "A" }), site({ key: "B", name: "B", lat: 10, lng: 10 })];
    const ev: Evidence = {
      ...noEvidence(),
      places: [place({ id: "pa", lat: items[0]!.lat, lng: items[0]!.lng, visited: true, date: "2026-02-01" }), place({ id: "pb", lat: 10, lng: 10, visited: true, date: "2025-01-01" })],
    };
    const states = itemStates("unesco", items, [stored("A", { status: "planned" })], ev);
    expect(progressOf(states)).toEqual({ visited: 0, planned: 1, wishlist: 0, total: 2 });
    expect(suggestionsOf("unesco", states).map((s) => s.key)).toEqual(["B", "A"]);
    expect(acceptedFields(states[1]!.suggestion!)).toEqual({ status: "visited", visited_on: "2025-01-01", place_id: "pb", memory_id: null, trip_id: "t1" });
  });

  it("filters by country, status, type and search", () => {
    const states = itemStates("unesco", UNESCO, [stored(KREMLIN.key, { status: "visited" })], noEvidence());
    expect(filterStates(states, { status: "visited" }).map((s) => s.item.key)).toEqual([KREMLIN.key]);
    expect(filterStates(states, { country: "RU", query: "red square" }).map((s) => s.item.key)).toEqual([KREMLIN.key]);
    expect(filterStates(states, { type: "natural" }).every((s) => s.item.type === "natural")).toBe(true);
    expect(filterStates(states, { query: "russia" }, (c) => (c === "RU" ? "Russia" : c)).length).toBeGreaterThan(10);
  });
});

describe("collection badges", () => {
  const base = (visits: StatsInput["collectionVisits"]): StatsInput => ({ today: "2026-12-11", currency: "AZN", home: { name: "Baku", lat: 40.4, lng: 49.87 }, trips: [], stays: [], cities: [], places: [], expenses: [], legs: [], collectionVisits: visits });

  it("counts UNESCO sites, capitals and wonders, dated by the visit", () => {
    const unesco = UNESCO.slice(0, 6).map((s, i) => ({ collection: "unesco" as const, key: s.key, country: null, date: `2026-0${i + 1}-15` }));
    const wonders = WONDERS.slice(0, 3).map((w) => ({ collection: "wonders" as const, key: w.key, country: null, date: "2025-08-01" }));
    const m = buildModel(base([...unesco, ...wonders]));
    const f = badgeFacts(m, new Set(), "2026-12-11");
    expect(f).toMatchObject({ unescoSites: 6, wonders: 3, capitals: 0 });
    const states = badgeStates(m, "all");
    const heritage = states.find((b) => b.def.id === "unesco")!;
    expect(heritage.tier).toBe(1);
    // The fifth site, not a trip's end or today, dates the first tier.
    expect(heritage.tierDates[0]).toBe("2026-05-15");
    expect(states.find((b) => b.def.id === "wonders-3")!.earned).toBe("2025-08-01");
    // Visits after the year's end don't count for that year.
    expect(badgeStates(m, 2025).find((b) => b.def.id === "unesco")!.tier).toBe(0);
  });

  it("completes a continent when every one of its UN countries' capitals is visited", () => {
    const oceania = UN_COUNTRIES_BY_CONTINENT.Oceania.filter((c) => CAPITAL_COUNTRIES.includes(c));
    expect(completeCapitalContinents(new Set(oceania), CAPITAL_COUNTRIES)).toEqual(["Oceania"]);
    expect(completeCapitalContinents(new Set(oceania.slice(1)), CAPITAL_COUNTRIES)).toEqual([]);
    const visits = oceania.map((code) => ({ collection: "capitals" as const, key: CAPITALS.find((c) => c.countries[0] === code)!.key, country: code, date: "2026-03-01" }));
    const f = badgeFacts(buildModel(base(visits)), new Set(), "2026-12-11");
    expect(f.capitals).toBe(oceania.length);
    expect(f.capitalContinents).toBe(1);
    expect(BADGES.find((b) => b.id === "capital-continent")!.rule(f)).toBe(1);
  });
});
