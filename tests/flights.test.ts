import { describe, expect, it } from "vitest";
import type { Booking } from "@/lib/types";
import airports from "@/data/airports.json";
import airlines from "@/data/airlines.openflights.json";
import { airportByCode, type AirportRow } from "@/lib/airports";
import { airlineByCode, airlineByName, airlineInitials, formatFlightNumber, parseFlightNumber, searchAirlines, type AirlineRow } from "@/lib/airline-data";
import {
  BOOKING_OWNED,
  duplicateKeys,
  effectiveStatus,
  flightFromBooking,
  flightKm,
  flightMinutes,
  flightsCsvRows,
  flightsFromCsv,
  flightTotals,
  guessMapping,
  isNightFlight,
  mapAirports,
  mapRoutes,
  parseCsvDate,
  parseCsvTime,
  planBookingSync,
  skipDuplicates,
  uniqueFlights,
  viewFlight,
  type BookingOwned,
  type FlightLookups,
  type FlightRow,
} from "@/lib/flights";
import { parseCsvRecords, toCsv } from "@/lib/csv";

const AP = airports as unknown as AirportRow[];
const AL = airlines as unknown as AirlineRow[];
const lk: FlightLookups = { airport: (c) => airportByCode(AP, c), airline: (c) => airlineByCode(AL, c), airlineByName: (n) => airlineByName(AL, n) };

const booking = (patch: Partial<Booking> = {}): Booking =>
  ({
    id: "b1",
    user_id: "u",
    created_at: "2026-12-01T00:00:00Z",
    trip_id: "t1",
    trip_country_id: null,
    city_id: null,
    document_id: null,
    type: "flight",
    title: "AZAL J2 8015",
    from_label: "GYD",
    to_label: "VKO",
    start_at: "2027-02-14T08:05",
    end_at: "2027-02-14T10:30",
    confirmation_no: "ABC123",
    cost: 200,
    currency: "AZN",
    status: "booked",
    start_tz: "Asia/Baku",
    end_tz: "Europe/Moscow",
    details: { carrier: "AZAL", number: "J2 8015", seat: "14A" },
    ...patch,
  }) as Booking;

const BEFORE = new Date("2027-01-01T00:00:00Z");
const row = (f: BookingOwned | Partial<FlightRow>, id = "f1"): FlightRow =>
  ({ id, user_id: "u", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", aircraft: null, seat_position: null, cabin: null, reason: null, notes: null, booking_id: null, ...f }) as FlightRow;

describe("great-circle distance", () => {
  it("GYD → VKO is about 1,900 km", () => {
    const f = flightFromBooking(booking(), null, lk, BEFORE)!;
    const km = flightKm(f)!;
    expect(km).toBeGreaterThan(1850);
    expect(km).toBeLessThan(1950);
  });
  it("is the same both ways and null without coordinates", () => {
    const a = { from_lat: 40.47, from_lng: 50.05, to_lat: 51.47, to_lng: -0.45 };
    expect(flightKm(a)).toBe(flightKm({ from_lat: 51.47, from_lng: -0.45, to_lat: 40.47, to_lng: 50.05 }));
    expect(flightKm({ ...a, to_lat: null })).toBeNull();
  });
  it("crosses the date line the short way", () => {
    // Tokyo Haneda → Los Angeles: ~8,800 km, not ~31,000.
    const km = flightKm({ from_lat: 35.55, from_lng: 139.78, to_lat: 33.94, to_lng: -118.41 })!;
    expect(km).toBeGreaterThan(8700);
    expect(km).toBeLessThan(8900);
  });
});

describe("duration across time zones", () => {
  it("Baku 08:05 → Moscow 10:30 is 3h 25m (Baku is an hour ahead)", () => {
    expect(flightMinutes({ dep_local: "2027-02-14T08:05", from_tz: "Asia/Baku", arr_local: "2027-02-14T10:30", to_tz: "Europe/Moscow" })).toBe(205);
  });
  it("lands the next day across many zones", () => {
    // Dubai 02:30 → New York 08:15 the same date: 14h 45m.
    expect(flightMinutes({ dep_local: "2027-03-01T02:30", from_tz: "Asia/Dubai", arr_local: "2027-03-01T08:15", to_tz: "America/New_York" })).toBe(14 * 60 + 45);
  });
  it("is null without a time or when the times run backwards", () => {
    expect(flightMinutes({ dep_local: null, from_tz: "Asia/Baku", arr_local: "2027-02-14T10:30", to_tz: "Europe/Moscow" })).toBeNull();
    expect(flightMinutes({ dep_local: "2027-02-14T12:00", from_tz: "UTC", arr_local: "2027-02-14T10:00", to_tz: "UTC" })).toBeNull();
  });
});

describe("booking → flight sync", () => {
  it("derives the route, airline, number, seat and zones from the booking", () => {
    const f = flightFromBooking(booking(), null, lk, BEFORE)!;
    expect(f).toMatchObject({ booking_id: "b1", source: "booking", date: "2027-02-14", airline_code: "J2", airline_name: "Azerbaijan Airlines", flight_number: "J2 8015", from_code: "GYD", to_code: "VKO", from_tz: "Asia/Baku", to_tz: "Europe/Moscow", seat: "14A", status: "upcoming" });
    expect(f.from_lat).not.toBeNull();
  });
  it("ignores other booking types and undated flights", () => {
    expect(flightFromBooking(booking({ type: "train" }), null, lk, BEFORE)).toBeNull();
    expect(flightFromBooking(booking({ start_at: null, end_at: null }), null, lk, BEFORE)).toBeNull();
  });
  it("a cancelled booking makes a cancelled flight", () => {
    expect(flightFromBooking(booking({ status: "cancelled" }), null, lk, BEFORE)!.status).toBe("cancelled");
  });
  it("turns completed after the arrival time, not before", () => {
    const f = flightFromBooking(booking(), null, lk, BEFORE)!;
    // 10:30 Moscow = 07:30 UTC.
    expect(effectiveStatus(f, new Date("2027-02-14T07:29:00Z"))).toBe("upcoming");
    expect(effectiveStatus(f, new Date("2027-02-14T07:30:00Z"))).toBe("completed");
    expect(effectiveStatus({ ...f, status: "cancelled" }, new Date("2030-01-01"))).toBe("cancelled");
  });
  it("creates one row for a new booking and nothing more once it is in step", () => {
    const derive = (b: Booking) => flightFromBooking(b, null, lk, BEFORE);
    const first = planBookingSync([booking()], [], derive);
    expect(first.upserts).toHaveLength(1);
    const stored = row(first.upserts[0]!);
    expect(planBookingSync([booking()], [stored], derive)).toEqual({ upserts: [], remove: [] });
  });
  it("editing the booking updates the same row (matched by booking id), never a second one", () => {
    const derive = (b: Booking) => flightFromBooking(b, null, lk, BEFORE);
    const stored = row({ ...planBookingSync([booking()], [], derive).upserts[0]!, aircraft: "A320", notes: "Window side" });
    const edited = booking({ start_at: "2027-02-15T09:00", end_at: "2027-02-15T11:30", details: { carrier: "AZAL", number: "J2 8015", seat: "2C" } });
    const plan = planBookingSync([edited], [stored], derive);
    expect(plan.upserts).toHaveLength(1);
    expect(plan.upserts[0]!.booking_id).toBe("b1");
    expect(plan.upserts[0]).toMatchObject({ date: "2027-02-15", seat: "2C" });
    // The sync writes only the booking's columns: what I added in the log stays.
    expect(Object.keys(plan.upserts[0]!).sort()).toEqual([...BOOKING_OWNED, "booking_id"].sort());
  });
  it("removes the row when the booking stops being a flight", () => {
    const derive = (b: Booking) => flightFromBooking(b, null, lk, BEFORE);
    const stored = row(planBookingSync([booking()], [], derive).upserts[0]!);
    expect(planBookingSync([booking({ type: "train" })], [stored], derive)).toEqual({ upserts: [], remove: ["f1"] });
  });
  it("keeps one row per booking even if two came back", () => {
    const a = row({ booking_id: "b1", created_at: "2026-01-01T00:00:00Z" }, "a");
    const b = row({ booking_id: "b1", created_at: "2026-02-01T00:00:00Z" }, "b");
    const m = row({ booking_id: null }, "m");
    expect(uniqueFlights([b, m, a]).map((r) => r.id)).toEqual(["a", "m"]);
  });
});

describe("airlines (OpenFlights)", () => {
  it("finds by code and name, and parses flight numbers", () => {
    expect(airlineByCode(AL, "tk")?.name).toBe("Turkish Airlines");
    expect(searchAirlines(AL, "pegasus")[0]?.code).toBe("PC");
    expect(parseFlightNumber("j28015")).toEqual({ code: "J2", number: "8015" });
    expect(parseFlightNumber("Sapsan")).toBeNull();
    expect(formatFlightNumber("TK", "335")).toBe("TK 335");
    expect(airlineInitials(null, "Some Regional Air")).toBe("SR");
  });
});

describe("CSV import", () => {
  const csv = ["Date,Flight,From,To,Departure,Arrival,Seat,Cabin", "2027-02-14,J2 8015,GYD,VKO,08:05,10:30,14A,economy", "15.03.2026,TK 335,IST,GYD,22:10,03:05,3C,business", "2026-05-01,,XXX,GYD,,,,"].join("\n");
  const records = parseCsvRecords(csv);
  const mapping = guessMapping(records[0]!);

  it("guesses the columns from the header", () => {
    expect(mapping).toMatchObject({ date: 0, flight_number: 1, from: 2, to: 3, departure: 4, arrival: 5, seat: 6, cabin: 7 });
  });
  it("reads rows and reports the ones it can't", () => {
    const res = flightsFromCsv(records.slice(1), mapping, lk);
    expect(res.flights.map((f) => f.flight_number)).toEqual(["J2 8015", "TK 335"]);
    expect(res.flights[1]).toMatchObject({ date: "2026-03-15", cabin: "business", dep_local: "2026-03-15T22:10" });
    expect(res.errors).toEqual([{ line: 4, message: "Unknown airport code: XXX" }]);
  });
  it("skips a duplicate of the log by date + flight number, or date + route", () => {
    const res = flightsFromCsv(records.slice(1), mapping, lk);
    const existing = [{ date: "2027-02-14", flight_number: "J28015", from_code: "GYD", to_code: "VKO", from_city: null, to_city: null }];
    const { fresh, duplicates } = skipDuplicates(res.flights, existing);
    expect(duplicates.map((f) => f.flight_number)).toEqual(["J2 8015"]);
    expect(fresh.map((f) => f.flight_number)).toEqual(["TK 335"]);
    // Same day and route without a number is a duplicate too.
    const byRoute = skipDuplicates([{ date: "2026-03-15", flight_number: null, from_code: "IST", to_code: "GYD", from_city: null, to_city: null }], res.flights);
    expect(byRoute.duplicates).toHaveLength(1);
  });
  it("skips a row repeated inside the same file", () => {
    const dup = flightsFromCsv(parseCsvRecords([records[0]!.join(","), "2027-02-14,J2 8015,GYD,VKO", "2027-02-14,J2 8015,GYD,VKO"].join("\n")).slice(1), mapping, lk);
    expect(skipDuplicates(dup.flights, []).duplicates).toHaveLength(1);
  });
  it("reads dates and times in the usual forms", () => {
    expect(parseCsvDate("14/02/2027")).toBe("2027-02-14");
    expect(parseCsvTime("2027-02-15 01:20", "2027-02-14")).toBe("2027-02-15T01:20");
    expect(parseCsvTime("7:05", "2027-02-14")).toBe("2027-02-14T07:05");
    expect(duplicateKeys({ date: "2027-02-14", flight_number: "j2-8015", from_code: "GYD", to_code: "VKO", from_city: null, to_city: null })).toEqual(["n|2027-02-14|J28015", "r|2027-02-14|GYD|VKO"]);
  });
  it("exports what it imports, quoted where needed", () => {
    const v = viewFlight(row({ ...flightFromBooking(booking(), null, lk, BEFORE)!, notes: 'Late, "very"' }), BEFORE);
    const text = toCsv(flightsCsvRows([v]));
    const back = parseCsvRecords(text);
    expect(back[1]![0]).toBe("2027-02-14");
    expect(back[1]!.at(-1)).toBe('Late, "very"');
    expect(back[1]![7]).toBe("205");
  });
});

describe("totals and map", () => {
  const now = new Date("2027-06-01T00:00:00Z");
  const base = flightFromBooking(booking(), null, lk, BEFORE)!;
  const back = { ...base, booking_id: null, date: "2027-02-20", dep_local: "2027-02-20T01:30", arr_local: "2027-02-20T04:40", from_code: "VKO", to_code: "GYD", from_lat: base.to_lat, from_lng: base.to_lng, to_lat: base.from_lat, to_lng: base.from_lng, from_tz: "Europe/Moscow", to_tz: "Asia/Baku", seat_position: "window" };
  const later = { ...base, booking_id: null, date: "2027-09-01", dep_local: "2027-09-01T08:00", arr_local: "2027-09-01T10:30" };
  const list = [viewFlight(row({ ...base, seat_position: "aisle" }, "a"), now), viewFlight(row(back, "b"), now), viewFlight(row(later, "c"), now)];

  it("counts completed flights, with a toggle for upcoming ones", () => {
    const t = flightTotals(list, { year: "all", includeUpcoming: false });
    expect(t.flights).toBe(2);
    expect(t.airports).toBe(2);
    expect(t.topRoute?.count).toBe(2);
    expect(t.topAirline?.code).toBe("J2");
    expect(t.seat).toEqual({ window: 50, aisle: 50, middle: 0, known: 2 });
    expect(flightTotals(list, { year: "all", includeUpcoming: true }).flights).toBe(3);
    expect(flightTotals(list, { year: 2026, includeUpcoming: true }).flights).toBe(0);
  });
  it("marks night flights by the local departure hour", () => {
    expect(list.map(isNightFlight)).toEqual([false, true, false]);
  });
  it("draws a route once with its count, and airports with their visits", () => {
    const routes = mapRoutes(list);
    expect(routes).toHaveLength(1);
    expect(routes[0]!.count).toBe(3);
    expect(mapAirports(list).find((a) => a.code === "GYD")!.visits).toBe(3);
  });
});
