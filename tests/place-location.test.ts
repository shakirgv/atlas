import { describe, expect, it } from "vitest";
import { centroid, cityAfterCountryChange, currentOrNextCountry, dialogCountries, initialLocation, locationPoints } from "@/lib/place-location";

const country = (id: string, trip_id: string, arrive: string | null, depart: string | null) => ({ id, trip_id, name: id, arrive_date: arrive, depart_date: depart });
const countries = [country("in", "t1", "2037-02-01", "2037-02-20"), country("lk", "t1", "2037-02-21", "2037-03-01"), country("ru", "t2", null, null)];
const city = (id: string, trip_country_id: string, lat: number | null = 10, lng: number | null = 20) => ({ id, trip_country_id, name: id, lat, lng });
const cities = [city("delhi", "in", 28.6, 77.2), city("agra", "in", 27.2, 78), city("colombo", "lk", 6.9, 79.8), city("kandy", "lk", 7.3, 80.6), city("moscow", "ru", 55.7, 37.6)];

describe("dialog countries", () => {
  it("lists the trip's countries, or all of them under All trips", () => {
    expect(dialogCountries(countries, "t1", false).map((c) => c.id)).toEqual(["in", "lk"]);
    expect(dialogCountries(countries, "t1", true)).toHaveLength(3);
  });
  it("picks the country being visited, else the next, else the first", () => {
    expect(currentOrNextCountry(countries, "2037-02-10")?.id).toBe("in");
    expect(currentOrNextCountry(countries, "2037-01-01")?.id).toBe("in");
    expect(currentOrNextCountry(countries, "2038-01-01")?.id).toBe("in");
    expect(currentOrNextCountry([countries[2]!], "2037-01-01")?.id).toBe("ru");
  });
});

describe("initial location", () => {
  const base = { countries, cities, today: "2037-02-25" };
  it("starts on a city and its country", () => expect(initialLocation({ ...base, cityId: "delhi" })).toEqual({ countryId: "in", cityId: "delhi" }));
  it("a place being edited wins", () => expect(initialLocation({ ...base, placeCityId: "kandy", cityId: "delhi" })).toEqual({ countryId: "lk", cityId: "kandy" }));
  it("a country alone leaves the city empty", () => expect(initialLocation({ ...base, tripCountryId: "in" })).toEqual({ countryId: "in", cityId: "" }));
  it("a country with one city selects it", () => expect(initialLocation({ ...base, tripCountryId: "ru", countries })).toEqual({ countryId: "ru", cityId: "moscow" }));
  it("without a filter uses the current country, with no city", () => expect(initialLocation(base)).toEqual({ countryId: "lk", cityId: "" }));
  it("ignores a country that isn't in the list", () => expect(initialLocation({ ...base, tripCountryId: "zz" }).countryId).toBe("lk"));
});

describe("country change", () => {
  it("keeps a city of the new country", () => expect(cityAfterCountryChange("delhi", "in", cities)).toBe("delhi"));
  it("clears a city of another country", () => expect(cityAfterCountryChange("delhi", "lk", cities)).toBe(""));
  it("selects the only city", () => expect(cityAfterCountryChange("delhi", "ru", cities)).toBe("moscow"));
});

describe("search and map points", () => {
  it("follows the city, else the country's cities", () => {
    expect(locationPoints(cities, "in", "delhi")).toEqual([{ lat: 28.6, lng: 77.2 }]);
    expect(locationPoints(cities, "lk", "")).toHaveLength(2);
    expect(locationPoints([city("x", "in", null, null)], "in", "")).toEqual([]);
  });
  it("centers on the middle of the points", () => {
    expect(centroid([{ lat: 0, lng: 0 }, { lat: 10, lng: 20 }])).toEqual({ lat: 5, lng: 10 });
    expect(centroid([])).toBeNull();
  });
});
