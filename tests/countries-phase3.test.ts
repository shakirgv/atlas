import { describe, expect, it } from "vitest";
import { legBooking, stayWarnings } from "@/lib/country-leg";
import { legCosts, stopLegPrices, uncountedLegTotal } from "@/lib/leg-costs";
import { tripCountrySchema } from "@/lib/validation";
import type { TripLeg } from "@/lib/trip-legs";

describe("stay warnings", () => {
  const others = [{ id: "in", name: "India", arrive_date: "2037-03-01", depart_date: "2037-03-20" }];
  it("warns outside the trip and on an overlap, not on a shared travel day", () => {
    expect(stayWarnings({ start: "2037-03-20", end: "2037-03-25" }, { tripStart: "2037-01-01", tripEnd: "2037-12-31", others })).toEqual([]);
    expect(stayWarnings({ start: "2037-03-15", end: "2037-03-25" }, { tripStart: "2037-01-01", tripEnd: "2037-12-31", others })).toEqual([{ kind: "overlap", name: "India", start: "2037-03-15", end: "2037-03-20" }]);
    expect(stayWarnings({ start: "2036-12-30", end: "2037-01-05" }, { tripStart: "2037-01-01", tripEnd: "2037-12-31", others: [] })[0]!.kind).toBe("outside");
  });
});

describe("leg booking", () => {
  it("prefills a booking from the leg, arriving the next day after midnight", () => {
    const leg = tripCountrySchema.parse({ status: "planned", transport_mode: "flight", transport_from: "Baku GYD", transport_to: "Moscow SVO", transport_carrier: "Aeroflot", transport_number: "SU1855", transport_depart_date: "2037-05-01", transport_depart_time: "23:10", transport_arrive_time: "01:20", transport_price: "180", transport_booked: true });
    expect(legBooking(leg, { tripId: "t", tripCountryId: "ru", countryName: "Russia", currency: "USD" })).toMatchObject({
      type: "flight",
      title: "Aeroflot SU1855 · Baku GYD → Moscow SVO",
      start_at: "2037-05-01T23:10",
      end_at: "2037-05-02T01:20",
      cost: 180,
      currency: "USD",
      status: "booked",
    });
  });
  it("keeps the old note as the leg's notes, up to 500 characters", () => {
    expect(tripCountrySchema.parse({ status: "planned", transport_note: "Pegasus PC123, 09:40" }).transport_note).toBe("Pegasus PC123, 09:40");
  });
});

describe("leg price", () => {
  const end = (name: string, home = false) => ({ name, lat: 0, lng: 0, home, tripCountryId: home ? null : "ru" });
  const leg = { key: "in", from: end("Baku", true), to: end("Moscow"), tripCountryId: "ru", mode: "flight", date: null, time: null, booking: null, bookingTitle: null, km: null, isReturn: false } as unknown as TripLeg;
  it("prices the way in from the typed price when no estimate or booking does", () => {
    const [c] = legCosts([leg], [], [], "USD", stopLegPrices([{ id: "ru", transport_price: 180 }]));
    expect(c).toMatchObject({ amount: 180, source: "leg" });
    expect(uncountedLegTotal([c!])).toBe(180);
    const [e] = legCosts([leg], [{ id: "x", kind: "planned", title: "Baku → Moscow", amount_base: 200, trip_country_id: "ru" }], [], "USD", { ru: 180 });
    expect(e).toMatchObject({ amount: 200, source: "estimate" });
  });
});
