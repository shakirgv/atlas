import { describe, expect, it } from "vitest";
import { placeOnDate } from "@/lib/stay";

const countries = [{ id: "ru", trip_id: "t", arrive_date: "2027-01-08", depart_date: "2027-01-18" }];
const cities = [
  { id: "msk", trip_country_id: "ru", arrive_date: "2027-01-08", depart_date: "2027-01-12" },
  { id: "spb", trip_country_id: "ru", arrive_date: "2027-01-12", depart_date: "2027-01-15" },
  { id: "kzn", trip_country_id: "ru", arrive_date: "2027-01-15", depart_date: "2027-01-18" },
];

describe("placeOnDate", () => {
  it("finds the city and the trip day", () => {
    const p = placeOnDate("2027-01-10", "t", countries, cities);
    expect(p.best).toEqual({ countryId: "ru", cityId: "msk" });
    expect(p.day).toBe(3);
  });
  it("offers both cities on a travel day and picks the one you arrive in", () => {
    const p = placeOnDate("2027-01-12", "t", countries, cities);
    expect(p.options.map((o) => o.cityId)).toEqual(["msk", "spb"]);
    expect(p.best?.cityId).toBe("spb");
  });
  it("falls back to the country when cities have no dates", () => {
    const p = placeOnDate("2027-01-10", "t", countries, cities.map((c) => ({ ...c, arrive_date: null, depart_date: null })));
    expect(p.best).toEqual({ countryId: "ru", cityId: null });
  });
  it("is empty outside the trip", () => {
    const p = placeOnDate("2027-02-01", "t", countries, cities);
    expect(p.best).toBeNull();
    expect(p.day).toBeNull();
    expect(placeOnDate("2027-01-01", "t", countries, cities).day).toBeNull();
  });
});
