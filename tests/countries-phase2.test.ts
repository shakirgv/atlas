import { describe, expect, it } from "vitest";
import { countryCardStats, countryPrep, entryBadge, filterCountries, mergeCardStats, mergeCountries, type ListFilters } from "@/lib/country-list";

describe("entry badge", () => {
  it("says what the Entry tab says", () => {
    expect(entryBadge(null).label).toBe("Not checked");
    expect(entryBadge({ requirement_type: "visa_free", status: "not_checked" })).toMatchObject({ tone: "good", label: "Visa free ✓" });
    expect(entryBadge({ requirement_type: "visa_required", status: "to_apply" })).toMatchObject({ tone: "bad", label: "Visa needed ✗" });
    expect(entryBadge({ requirement_type: "e_visa", status: "approved" }).label).toBe("e-Visa ✓");
  });
});

describe("country prep", () => {
  it("weighs four checks and never claims 100% with one open", () => {
    expect(countryPrep({ cities: 3, citiesPlanned: 3, entryVerified: true, estimates: true, documents: true }).percent).toBe(100);
    const p = countryPrep({ cities: 10, citiesPlanned: 5, entryVerified: true, estimates: false, documents: false });
    expect(p.percent).toBe(38);
    expect(p.open.map((o) => o.label)).toEqual(["Plan days in each city", "Add estimates", "Link documents"]);
  });
});

describe("card stats", () => {
  it("counts a stop's cities, places, estimates and planned cities", () => {
    const s = countryCardStats({
      countries: [{ id: "ru", arrive_date: "2037-05-01", depart_date: "2037-05-10", budget: 1000 }],
      cities: [{ id: "msk", trip_country_id: "ru" }, { id: "spb", trip_country_id: "ru" }, { id: "kzn", trip_country_id: "ru" }],
      days: [{ id: "d1", trip_country_id: "ru", city_id: "msk", title: "Kremlin", notes: null }],
      items: [],
      places: [{ city_id: "msk" }, { city_id: "spb" }],
      expenses: [{ kind: "planned", trip_country_id: "ru", amount_base: 400 }, { kind: "actual", trip_country_id: "ru", amount_base: 50 }],
      entries: [{ trip_country_id: "ru", requirement_type: "e_visa", status: "to_apply", document_id: null }],
      documents: [],
    }).ru!;
    expect(s).toMatchObject({ cities: 3, days: 1, places: 2, estimated: 400, cap: 1000 });
    expect(s.entry.tone).toBe("bad");
    expect(s.prep.percent).toBe(Math.round(((1 / 3 + 1) / 4) * 100));
  });
});

describe("all trips", () => {
  const c = (id: string, code: string, trip_id: string, display: "planned" | "visited" | "wishlist" = "planned") => ({ id, code, trip_id, display, name: code, region: "Asia", arrive_date: null, depart_date: null });
  it("shows each country once, wishlist ones only when in no real trip", () => {
    const list = mergeCountries([c("a", "IN", "t1"), c("b", "RU", "t1"), c("c", "IN", "t2", "visited"), c("d", "JP", "dream"), c("e", "RU", "dream")], new Set(["dream"]), "t2");
    expect(list.map((x) => x.code)).toEqual(["IN", "RU", "JP"]);
    expect(list[0]).toMatchObject({ id: "c", display: "visited", tripIds: ["t1", "t2"] });
    expect(list[2]!.display).toBe("wishlist");
    const f: ListFilters = { query: "", status: "all", continent: "all", trip: "t1", sort: "route", view: "grid", missingDates: false, missingItinerary: false };
    expect(filterCountries(list, f, {}).map((x) => x.code)).toEqual(["IN", "RU"]);
  });
  it("adds up a merged card", () => {
    const base = { cities: 2, days: 3, places: 1, estimated: 100, cap: null, entry: entryBadge(null), reverify: false, prep: countryPrep({ cities: 0, citiesPlanned: 0, entryVerified: false, estimates: false, documents: false }) };
    expect(mergeCardStats({ a: base, b: { ...base, cap: 500 } }, "a", ["a", "b"])).toMatchObject({ cities: 4, days: 6, estimated: 200, cap: 500 });
  });
});
