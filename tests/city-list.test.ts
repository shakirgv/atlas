import { describe, expect, it } from "vitest";
import { cityCardInfo, cityRange, miniRoute, statusCounts } from "@/lib/city-list";
import { citiesWithoutStay } from "@/lib/city-page";
import type { Booking, City, Expense, TripCountry } from "@/lib/types";

const country = { id: "ru", trip_id: "t", code: "RU", name: "Russia", order_index: 0, arrive_date: "2027-02-01", depart_date: "2027-02-10", transport_mode: null, lat: null, lng: null } as unknown as TripCountry;
const city = (id: string, name: string, i: number, a: string, d: string) => ({ id, name, trip_country_id: "ru", order_index: i, arrive_date: a, depart_date: d, lat: null, lng: null, transport_mode: i === 0 ? null : "train" }) as unknown as City;
const CITIES = [city("m", "Moscow", 0, "2027-02-01", "2027-02-05"), city("s", "Saint Petersburg", 1, "2027-02-05", "2027-02-08"), city("k", "Kazan", 2, "2027-02-08", "2027-02-10")];
const hotel = { id: "b1", trip_id: "t", trip_country_id: "ru", city_id: "m", type: "hotel", title: "Hotel Metropol", status: "booked", start_at: "2027-02-01T15:00", end_at: "2027-02-05T11:00" } as unknown as Booking;

describe("city list", () => {
  it("shows the stay name, budget and the way on for each city", () => {
    const exp = [{ id: "e1", city_id: "m", kind: "planned", amount_base: 300, category: "food", title: "" }] as unknown as Expense[];
    const info = cityCardInfo({ trips: [{ id: "t" }], countries: [country as never], cities: CITIES, days: [], items: [], bookings: [hotel], expenses: exp, settings: null });
    expect(info.m!.hotel).toBe("Hotel Metropol");
    expect(info.s!.hotel).toBeNull();
    expect(info.m!.budget).toEqual({ amount: 300, spent: false });
    expect(info.s!.budget).toBeNull();
    expect(info.m!.next?.to).toBe("Saint Petersburg");
    expect(info.k!.next?.toHome).toBe(true);
  });

  it("prefers the spent amount once something is spent", () => {
    const exp = [
      { id: "e1", city_id: "m", kind: "planned", amount_base: 300, category: "food", title: "" },
      { id: "e2", city_id: "m", kind: "actual", amount_base: 120, category: "food", title: "" },
    ] as unknown as Expense[];
    const info = cityCardInfo({ trips: [{ id: "t" }], countries: [country as never], cities: CITIES, days: [], items: [], bookings: [], expenses: exp, settings: null });
    expect(info.m!.budget).toEqual({ amount: 120, spent: true });
  });

  it("truncates the mini route with a +N", () => {
    expect(miniRoute(["A", "B", "C"])).toEqual({ text: "A → B → C", more: 0 });
    expect(miniRoute(["A", "B", "C", "D", "E"])).toEqual({ text: "A → B → C", more: 2 });
  });

  it("counts statuses in the given scope", () => {
    const list = [{ display: "planned" }, { display: "planned" }, { display: "visited" }];
    expect(statusCounts(list, ["ongoing", "planned", "visited", "wishlist"])).toEqual({ all: 3, ongoing: 0, planned: 2, visited: 1, wishlist: 0 });
  });

  it("gives the first arrival and last departure of a country's cities", () => {
    expect(cityRange(CITIES)).toEqual({ start: "2027-02-01", end: "2027-02-10" });
    expect(cityRange([{ arrive_date: null, depart_date: null }])).toEqual({ start: null, end: null });
  });

  it("lists upcoming cities that have nights but no stay booked", () => {
    const missing = citiesWithoutStay(CITIES, [hotel], "2027-01-01");
    expect(missing.map((c) => c.name)).toEqual(["Saint Petersburg", "Kazan"]);
    // A stay that has ended, and a same-day visit, are not asked for.
    expect(citiesWithoutStay(CITIES, [hotel], "2027-03-01")).toEqual([]);
    expect(citiesWithoutStay([city("x", "Day trip", 0, "2027-02-03", "2027-02-03")], [], "2027-01-01")).toEqual([]);
  });
});
