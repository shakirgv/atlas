import { describe, expect, it } from "vitest";
import type { Booking } from "@/lib/types";
import { dayShift, fmtMinutes, noteMinutes, spanMinutes, timeCheck, zoneLabel } from "@/lib/booking-time";
import { derivePlace, zonesOf, type PlaceCtx } from "@/lib/booking-place";
import { airportByCode, codeInLabel, searchAirports, type AirportRow } from "@/lib/airports";
import { bookingGroup, extrasOf, splitCarrier } from "@/lib/booking-model";
import { bookingIcs, cancelState, directionsUrl, duplicateDraft, paymentDue } from "@/lib/booking-actions";
import { bookingAlerts, checkInWindow, upcomingCheckIns } from "@/lib/booking-alerts";
import { bookingGaps, coveredNights } from "@/lib/booking-gaps";
import { datesIn, parsedBookingSchema, regexParse } from "@/lib/booking-parse";
import { checkInLink, findAirline } from "@/lib/airlines";
import { bookingBaseCost, legCosts } from "@/lib/leg-costs";
import { buildBookingViews, baseCost } from "@/lib/booking-view";
import { bookingSearchText, matchesBookingQuery } from "@/lib/booking-search";
import type { TripLeg } from "@/lib/trip-legs";
import airports from "@/data/airports.json";

const ROWS = airports as unknown as AirportRow[];

const booking = (patch: Partial<Booking>): Booking =>
  ({
    id: "b1",
    user_id: "u",
    created_at: "2026-12-01T00:00:00Z",
    trip_id: "t",
    trip_country_id: null,
    city_id: null,
    document_id: null,
    type: "flight",
    title: "AZAL J2 8015",
    from_label: null,
    to_label: null,
    start_at: null,
    end_at: null,
    confirmation_no: null,
    cost: null,
    currency: null,
    status: "booked",
    ...patch,
  }) as Booking;

const CTX: PlaceCtx = {
  countries: [{ id: "ru", code: "RU", name: "Russia", flag: "🇷🇺" }],
  cities: [
    { id: "msk", trip_country_id: "ru", name: "Moscow", lat: 55.75, lng: 37.62, tz: "Europe/Moscow" },
    { id: "spb", trip_country_id: "ru", name: "St. Petersburg", lat: 59.94, lng: 30.31, tz: "Europe/Moscow" },
    { id: "kzn", trip_country_id: "ru", name: "Kazan", lat: 55.79, lng: 49.12, tz: "Europe/Moscow" },
  ],
  days: [{ date: "2027-02-18", city_id: "spb", trip_country_id: "ru" }],
  home: { name: "Baku", tz: "Asia/Baku" },
  airport: (code) => airportByCode(ROWS, code),
};

const GYD_VKO = booking({ from_label: "GYD", to_label: "VKO", start_at: "2027-02-11T08:05:00+00:00", end_at: "2027-02-11T10:30:00+00:00", confirmation_no: "QX4H8T", cost: 520, currency: "AZN" });

describe("booking times", () => {
  it("reads GYD → VKO in each airport's zone: 08:05 Baku to 10:30 Moscow is 3h 25m", () => {
    const z = zonesOf(GYD_VKO, CTX);
    expect(z).toEqual({ start: "Asia/Baku", end: "Europe/Moscow", guessed: true });
    expect(zoneLabel(z.start)).toBe("Baku time");
    expect(zoneLabel(z.end)).toBe("Moscow time");
    const mins = spanMinutes(GYD_VKO.start_at, z.start, GYD_VKO.end_at, z.end)!;
    expect(fmtMinutes(mins)).toBe("3h 25m");
  });

  it("looks up the zone of an airport saved by its code alone", () => {
    const coded = { ...GYD_VKO, from_label: "Baku", to_label: "Moscow", details: { from: { code: "GYD" }, to: { code: "VKO" } } };
    expect(zonesOf(coded, CTX)).toEqual({ start: "Asia/Baku", end: "Europe/Moscow", guessed: true });
  });

  it("warns when the times don't match the leg note, are negative or too long", () => {
    expect(noteMinutes("~2.5h by plane")).toBe(150);
    expect(noteMinutes("about 2h 30m")).toBe(150);
    expect(noteMinutes("90 min")).toBe(90);
    expect(timeCheck({ type: "flight", minutes: 205, expected: 150 })?.text).toBe("Check times: 3h 25m by these times");
    expect(timeCheck({ type: "flight", minutes: 160, expected: 150 })).toBeNull();
    expect(timeCheck({ type: "flight", minutes: -30 })?.text).toBe("Check times: −30m by these times");
    expect(timeCheck({ type: "flight", minutes: 21 * 60 })).not.toBeNull();
    expect(timeCheck({ type: "train", minutes: 21 * 60 })).toBeNull();
  });

  it("shows +1 and the real duration for a night train across midnight", () => {
    const train = booking({ type: "train", title: "Red Arrow 002", from_label: "Moscow Leningradsky", to_label: "St. Petersburg Moskovsky", start_at: "2027-02-14T23:55", end_at: "2027-02-15T07:55" });
    const z = zonesOf(train, CTX);
    expect(z.start).toBe("Europe/Moscow");
    expect(dayShift(train.start_at, train.end_at)).toBe(1);
    expect(fmtMinutes(spanMinutes(train.start_at, z.start, train.end_at, z.end)!)).toBe("8h");
  });

  it("keeps saved zones and drops the guessed flag only when saved by hand", () => {
    expect(zonesOf({ ...GYD_VKO, start_tz: "Asia/Baku", end_tz: "Europe/Moscow", tz_guessed: false }, CTX).guessed).toBe(false);
    expect(zonesOf({ ...GYD_VKO, start_tz: "Asia/Baku", end_tz: "Europe/Moscow", tz_guessed: true }, CTX).guessed).toBe(true);
  });
});

describe("country and city filled in", () => {
  it("puts a flight in the city it arrives in and remembers where it left from", () => {
    expect(derivePlace(GYD_VKO, CTX)).toEqual({ trip_country_id: "ru", city_id: "msk", from_city: "Baku" });
  });
  it("puts a stay in the city of its pin, else its itinerary day", () => {
    const pinned = booking({ type: "hotel", title: "Hotel", details: { to: { lat: 55.76, lng: 37.6 } } });
    expect(derivePlace(pinned, CTX).city_id).toBe("msk");
    const byDay = booking({ type: "hotel", title: "Hotel", start_at: "2027-02-18T14:00" });
    expect(derivePlace(byDay, CTX).city_id).toBe("spb");
  });
  it("keeps a country and city already chosen", () => {
    expect(derivePlace({ ...GYD_VKO, trip_country_id: "ru", city_id: "kzn" }, CTX).city_id).toBe("kzn");
  });
});

describe("airports", () => {
  it("finds by code, city or a word of the name", () => {
    expect(searchAirports(ROWS, "GYD")[0]?.code).toBe("GYD");
    expect(searchAirports(ROWS, "Baku")[0]?.code).toBe("GYD");
    expect(searchAirports(ROWS, "Heydar").map((a) => a.code)).toContain("GYD");
    expect(airportByCode(ROWS, "vko")?.tz).toBe("Europe/Moscow");
    expect(codeInLabel("Baku (GYD)")).toBe("GYD");
    expect(codeInLabel("Moscow Leningradsky")).toBeNull();
  });
});

describe("statuses and payment", () => {
  it("old rows without a payment status: confirmed tickets paid, stays and pending not paid", () => {
    expect(extrasOf(booking({ status: "booked" })).paymentStatus).toBe("paid");
    expect(extrasOf(booking({ status: "pending", cost: 300 })).paymentStatus).toBe("not_paid");
    expect(extrasOf(booking({ type: "hotel", status: "booked" })).paymentStatus).toBe("not_paid");
  });
  it("what is still due on a deposit, and by when", () => {
    expect(paymentDue(booking({ type: "hotel", cost: 800, currency: "AZN", payment_status: "deposit", amount_paid: 300, payment_due: "2027-02-10" }))).toEqual({ amount: 500, currency: "AZN", due: "2027-02-10" });
    expect(paymentDue(booking({ type: "hotel", cost: 800, currency: "AZN", payment_status: "pay_at_property", start_at: "2027-02-12T14:00" }))?.due).toBe("2027-02-12");
    expect(paymentDue(booking({ cost: 800, payment_status: "paid" }))).toBeNull();
  });
  it("free cancellation turns amber with 3 days left and grey when over", () => {
    const hotel = booking({ type: "hotel", free_cancel_until: "2027-02-05T18:00:00+00:00" });
    const z = { start: "Europe/Moscow", end: "Europe/Moscow", guessed: false };
    expect(cancelState(hotel, z, new Date("2027-01-20T00:00:00Z"))?.tone).toBe("ok");
    expect(cancelState(hotel, z, new Date("2027-02-03T12:00:00Z"))?.tone).toBe("soon");
    expect(cancelState(hotel, z, new Date("2027-02-05T16:00:00Z"))?.tone).toBe("expired");
  });
});

describe("Heads-up", () => {
  const z = { start: "Asia/Baku", end: "Europe/Moscow", guessed: false };
  it("check-in opens 24h before departure, with the airline's link", () => {
    const w = checkInWindow(GYD_VKO, z)!;
    expect(w.departs.toISOString()).toBe("2027-02-11T04:05:00.000Z");
    expect(w.opens.toISOString()).toBe("2027-02-10T04:05:00.000Z");
    expect(w.known).toBe(true);
    const items = [{ booking: GYD_VKO, zones: z, city: "Moscow" }];
    expect(bookingAlerts(items, new Date("2027-02-10T03:00:00Z"), "2027-02-10").some((a) => a.id.startsWith("checkin"))).toBe(false);
    const open = bookingAlerts(items, new Date("2027-02-10T05:00:00Z"), "2027-02-10").find((a) => a.id.startsWith("checkin"));
    expect(open?.title).toBe("Online check-in is open for AZAL J2 8015");
    expect(open?.href).toMatch(/^https:\/\/www\.azal\.az/);
    expect(upcomingCheckIns(items, new Date("2027-02-09T12:00:00Z"))).toHaveLength(1);
  });
  it("names the stay by city when free cancellation is ending", () => {
    const hotel = booking({ id: "h", type: "hotel", title: "Hotel Metropol", free_cancel_until: "2027-02-05T18:00:00+00:00" });
    const alerts = bookingAlerts([{ booking: hotel, zones: { start: "Europe/Moscow", end: "Europe/Moscow", guessed: false }, city: "Moscow" }], new Date("2027-02-02T18:00:00Z"), "2027-02-02");
    expect(alerts[0]?.title).toBe("Free cancellation for Moscow hotel ends in 3 days");
  });
  it("leaves cancelled bookings out", () => {
    expect(bookingAlerts([{ booking: { ...GYD_VKO, status: "cancelled" }, zones: z, city: null }], new Date("2027-02-10T05:00:00Z"), "2027-02-10")).toEqual([]);
  });
});

describe("airlines", () => {
  it("knows AZAL by name or code, and searches for the rest", () => {
    expect(findAirline("AZAL", null)?.code).toBe("J2");
    expect(findAirline(null, "TK 335")?.name).toBe("Turkish Airlines");
    expect(checkInLink("Ural Airlines", "U6 123")).toMatchObject({ known: false, hours: 24 });
    expect(checkInLink("Ural Airlines").url).toContain("Ural%20Airlines%20online%20check-in");
  });
});

describe("card actions", () => {
  it("a calendar file in UTC from each end's zone", () => {
    const ics = bookingIcs(GYD_VKO, { start: "Asia/Baku", end: "Europe/Moscow", guessed: false }, new Date("2026-12-10T00:00:00Z"));
    expect(ics).toContain("DTSTART:20270211T040500Z");
    expect(ics).toContain("DTEND:20270211T073000Z");
    expect(ics).toContain("Reference: QX4H8T");
  });
  it("duplicate as return swaps the ends and clears the dates and reference", () => {
    const back = duplicateDraft({ ...GYD_VKO, start_tz: "Asia/Baku", end_tz: "Europe/Moscow" });
    expect([back.from_label, back.to_label, back.start_at, back.confirmation_no, back.start_tz]).toEqual(["VKO", "GYD", null, null, "Europe/Moscow"]);
  });
  it("directions go to the airport", () => {
    expect(directionsUrl(GYD_VKO)).toContain("destination=GYD");
  });
  it("splits a flight title into airline and number", () => {
    expect(splitCarrier("AZAL J2 8015")).toEqual({ carrier: "AZAL", number: "J2 8015" });
    expect(splitCarrier("Sapsan 752A")).toEqual({ carrier: "Sapsan", number: "752A" });
    expect(splitCarrier("Hotel Metropol")).toEqual({ carrier: "Hotel Metropol", number: null });
  });
});

describe("gaps", () => {
  const end = (key: string, name: string, extra: Partial<TripLeg["from"]> = {}) => ({ key, name, lat: null, lng: null, tripCountryId: "ru", countryCode: "RU", arrive: null, depart: null, nights: null, ...extra });
  const leg = (from: TripLeg["from"], to: TripLeg["to"], date: string, booked: boolean): TripLeg => ({ key: `${from.key}>${to.key}`, from, to, tripCountryId: to.tripCountryId, mode: "flight", date, time: null, booking: booked ? "booked" : null, bookingTitle: null, km: 1000, isReturn: Boolean(to.home) });

  it("lists Kazan → Baku when the way home isn't booked, with a prefilled draft", () => {
    const home = end("home", "Baku", { home: true, tripCountryId: null, countryCode: null });
    const gaps = bookingGaps({
      tripId: "t",
      legs: [leg(home, end("city:msk", "Moscow"), "2027-02-11", true), leg(end("city:kzn", "Kazan"), home, "2027-02-23", false)],
      stops: [],
      bookings: [],
      airportCode: (city) => ({ Kazan: "KZN", Baku: "GYD" })[city] ?? null,
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ kind: "leg", title: "Kazan → Baku", date: "2027-02-23", detail: "no booking" });
    expect(gaps[0]!.draft).toMatchObject({ type: "flight", from_label: "KZN", to_label: "GYD", start_at: "2027-02-23", trip_id: "t" });
  });

  it("finds nights no stay covers, as one run per gap", () => {
    const gaps = bookingGaps({
      tripId: "t",
      legs: [],
      stops: [{ key: "city:spb", name: "St. Petersburg", tripCountryId: "ru", arrive: "2027-02-15", depart: "2027-02-19" }],
      bookings: [{ type: "hotel", status: "booked", start_at: "2027-02-15T14:00", end_at: "2027-02-17T12:00" }],
    });
    expect(gaps).toEqual([expect.objectContaining({ kind: "stay", title: "St. Petersburg", detail: "2 nights not covered (17–19 Feb)" })]);
  });

  it("a night train covers its night; a cancelled stay doesn't", () => {
    const nights = coveredNights([
      { type: "train", status: "booked", start_at: "2027-02-14T23:55", end_at: "2027-02-15T07:55" },
      { type: "hotel", status: "cancelled", start_at: "2027-02-16T14:00", end_at: "2027-02-17T12:00" },
    ]);
    expect([...nights]).toEqual(["2027-02-14"]);
  });
});

describe("paste to fill", () => {
  const AZAL = `Azerbaijan Airlines - Booking confirmation
Booking reference: QX4H8T
Passenger: MR TRAVELLER
Flight J2 8015  Baku (GYD) - Moscow Vnukovo (VKO)
Departure: 11 Feb 2027 08:05  Arrival: 11 Feb 2027 10:30
Total: 520.00 AZN`;

  it("finds the PNR, codes, flight number and dates without AI", () => {
    expect(regexParse(AZAL)).toMatchObject({ pnr: "QX4H8T", from: "GYD", to: "VKO", number: "J2 8015", depart: "2027-02-11T08:05", arrive: "2027-02-11T10:30", type: "flight" });
  });
  it("reads dates in common formats", () => {
    expect(datesIn("14.02.2027 at 23:55 and 2027-02-15T07:55, Feb 20, 2027")).toEqual(["2027-02-14T23:55", "2027-02-15T07:55", "2027-02-20"]);
  });
  it("the AI's JSON must match the schema", () => {
    const ok = { type: "flight", carrier: "AZAL", number: "J2 8015", from: "GYD", to: "VKO", depart: "2027-02-11T08:05", arrive: "2027-02-11T10:30", pnr: "QX4H8T", cost: 520, currency: "AZN", property_name: null, address: null, check_in: null, check_out: null, seat: null, terminal_from: null, terminal_to: null, baggage: null, room_type: null, guests: null };
    expect(parsedBookingSchema.safeParse(ok).success).toBe(true);
    expect(parsedBookingSchema.safeParse({ ...ok, depart: "11 Feb 08:05" }).success).toBe(false);
  });
});

describe("money", () => {
  const rates = { base: "AZN", rates: { RUB: 53.85 }, updatedAt: "Thu, 10 Dec 2026 00:00:01 +0000", stale: false };
  it("a booking in roubles counts in AZN, never when cancelled", () => {
    expect(bookingBaseCost({ title: "x", cost: 28000, currency: "RUB" }, "AZN", rates)).toBe(519.96);
    expect(bookingBaseCost({ title: "x", cost: 28000, currency: "RUB", status: "cancelled" }, "AZN", rates)).toBeNull();
    expect(bookingBaseCost({ title: "x", cost: 28000, currency: "RUB" }, "AZN", null)).toBeNull();
  });
  it("the card shows the base amount and totals use it", () => {
    const [v] = buildBookingViews({ bookings: [booking({ type: "hotel", title: "Hotel", cost: 28000, currency: "RUB" })], ctx: CTX, documents: [], attachments: new Map(), rates, baseCurrency: "AZN" });
    expect(v!.base).toMatchObject({ amount: 519.96, currency: "AZN", rateDate: rates.updatedAt });
    expect(baseCost(v!, "AZN")).toBe(519.96);
  });
  it("leg costs take a converted booking", () => {
    const l = { key: "k", from: { name: "Moscow" }, to: { name: "Kazan" }, mode: "train", date: null, isReturn: false, bookingTitle: "Train 2", tripCountryId: "ru" } as unknown as TripLeg;
    expect(legCosts([l], [], [{ title: "Train 2", cost: 5385, currency: "RUB" }], "AZN", {}, rates)[0]!.amount).toBe(100);
  });
  it("groups types for the filter chips", () => {
    expect(["flight", "car", "hotel", "tour", "other"].map(bookingGroup)).toEqual(["transport", "transport", "stays", "tours", "other"]);
  });
});

describe("booking search", () => {
  const views = buildBookingViews({
    bookings: [
      { ...GYD_VKO, id: "f", title: "AZAL Baku → Moscow", details: { carrier: "AZAL", number: "J2 8015" } },
      booking({ id: "h", type: "hotel", title: "Hotel Metropol", to_label: "Teatralny Proyezd 2", start_at: "2027-02-11T14:00:00+00:00", confirmation_no: "MET-55821", notes: "Late check-in agreed" }),
    ],
    ctx: CTX,
    documents: [],
    attachments: new Map(),
    rates: null,
    baseCurrency: "AZN",
  });
  const find = (q: string) => views.filter((v) => matchesBookingQuery(bookingSearchText(v), q)).map((v) => v.booking.id);

  it("finds by title, reference, airport code, carrier, notes and type", () => {
    expect(find("metropol")).toEqual(["h"]);
    expect(find("qx4h8t")).toEqual(["f"]);
    expect(find("MET55821")).toEqual(["h"]);
    expect(find("vko")).toEqual(["f"]);
    expect(find("j2 8015")).toEqual(["f"]);
    expect(find("late check")).toEqual(["h"]);
    expect(find("hotel")).toEqual(["h"]);
  });
  it("finds by date, needs every word, and an empty query shows all", () => {
    expect(find("11 feb")).toEqual(["f", "h"]);
    expect(find("february")).toEqual(["f", "h"]);
    expect(find("azal metropol")).toEqual([]);
    expect(find("  ")).toEqual(["f", "h"]);
  });
});

describe("airport ranking", () => {
  it("puts military fields below airports with passenger flights", () => {
    const codes = searchAirports(ROWS, "London", 8).map((a) => a.code);
    expect(codes).toContain("LHR");
    // RAF Northolt is either left out or comes last.
    expect([-1, codes.length - 1]).toContain(codes.indexOf("NHT"));
  });
});
