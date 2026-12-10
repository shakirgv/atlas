import { describe, expect, it } from "vitest";
import { cityOnDate, contextDate, FALLBACK_NUMBER, locationSmsHref, mapHref, nextDeparture, numberTiles, pickTrip, sosActive, stayTonight, taxiTargets, telegramHref, whatsappHref, type SosTrip } from "@/lib/sos";
import { emergencyPhrases, taxiPhrase } from "@/lib/language/emergency";

const russia: SosTrip = {
  id: "t1",
  title: "Russia Winter 2027",
  start: "2027-01-20",
  end: "2027-02-02",
  countries: [
    {
      id: "c1",
      code: "RU",
      name: "Russia",
      arrive: "2027-01-20",
      depart: "2027-02-02",
      numbers: { general: "112", police: "102", ambulance: "103", fire: "101" },
      embassy: { name: "Embassy of Azerbaijan", phone: "+7 495 000 00 00", emergencyPhone: null, email: null, address: "Moscow", url: null },
      languages: ["ru"],
    },
  ],
  cities: [
    { id: "msk", countryId: "c1", name: "Moscow", arrive: "2027-01-20", depart: "2027-01-26", tz: "Europe/Moscow", lat: 55.75, lng: 37.62 },
    { id: "spb", countryId: "c1", name: "Saint Petersburg", arrive: "2027-01-26", depart: "2027-02-02", tz: "Europe/Moscow", lat: 59.94, lng: 30.31 },
  ],
  stays: [
    { id: "h1", title: "Hotel Moscow", address: "Tverskaya 1", localAddress: "Тверская ул., 1", translit: "Tverskaya ul., 1", phone: "+7 495 111", lat: 55.76, lng: 37.61, checkIn: "2027-01-20", checkOut: "2027-01-26", cityId: "msk", countryId: "c1" },
    { id: "h2", title: "Hotel Neva", address: "Nevsky 10", localAddress: null, translit: null, phone: null, lat: null, lng: null, checkIn: "2027-01-26", checkOut: "2027-02-02", cityId: "spb", countryId: "c1" },
  ],
  transport: [{ id: "f1", type: "flight", title: "SU 1", departLocal: "2027-02-02T10:00", tz: "Europe/Moscow", fromName: "Pulkovo", fromCode: "LED", fromCity: "Saint Petersburg", lat: 59.8, lng: 30.26 }],
  places: [{ id: "p1", name: "Hermitage", address: "Palace Sq 2", localAddress: null, translit: null, lat: 59.94, lng: 30.31, cityId: "spb" }],
};

describe("pickTrip", () => {
  const later = { ...russia, id: "t2", start: "2027-06-01", end: "2027-06-10" };
  it("is the ongoing trip, from the day before it starts", () => {
    expect(pickTrip([later, russia], "2027-01-19")?.when).toBe("current");
    expect(pickTrip([later, russia], "2027-01-25")?.trip.id).toBe("t1");
  });
  it("is the next trip before, and the last one after", () => {
    expect(pickTrip([later, russia], "2027-01-10")).toMatchObject({ when: "next", trip: { id: "t1" } });
    expect(pickTrip([later, russia], "2027-03-01")).toMatchObject({ when: "next", trip: { id: "t2" } });
    expect(pickTrip([later, russia], "2027-07-01")).toMatchObject({ when: "last", trip: { id: "t2" } });
  });
  it("shows the floating button from 24 h before departure", () => {
    expect(sosActive([russia], "2027-01-18")).toBe(false);
    expect(sosActive([russia], "2027-01-19")).toBe(true);
    expect(sosActive([russia], "2027-02-03")).toBe(false);
  });
});

describe("context", () => {
  it("uses the trip's first day before it starts", () => {
    expect(contextDate(russia, "2027-01-01")).toBe("2027-01-20");
    expect(contextDate(russia, "2027-01-22")).toBe("2027-01-22");
  });
  it("finds the city of the day, the arriving one on a travel day", () => {
    expect(cityOnDate(russia, "2027-01-22").city?.name).toBe("Moscow");
    expect(cityOnDate(russia, "2027-01-26").city?.name).toBe("Saint Petersburg");
    expect(cityOnDate(russia, "2027-01-22").country?.code).toBe("RU");
  });
  it("finds tonight's stay", () => {
    expect(stayTonight(russia.stays, "2027-01-22")?.id).toBe("h1");
    expect(stayTonight(russia.stays, "2027-01-26")?.id).toBe("h2");
    expect(stayTonight(russia.stays, "2027-01-10")?.id).toBe("h1");
  });
});

describe("numbers", () => {
  it("lists the country's numbers", () => {
    expect(numberTiles(russia.countries[0]!.numbers)).toEqual({
      fallback: false,
      tiles: [
        { key: "general", number: "112" },
        { key: "police", number: "102" },
        { key: "ambulance", number: "103" },
        { key: "fire", number: "101" },
      ],
    });
  });
  it("falls back to 112", () => {
    expect(numberTiles({ general: null, police: " ", ambulance: null, fire: null })).toEqual({ fallback: true, tiles: [{ key: "general", number: FALLBACK_NUMBER }] });
    expect(numberTiles(null).fallback).toBe(true);
  });
});

describe("taxi", () => {
  it("offers the hotel, the next departure and the city's places", () => {
    const targets = taxiTargets(russia, russia.stays[1]!, "spb", "2027-01-30");
    expect(targets.map((t) => t.kind)).toEqual(["stay", "departure", "place"]);
    expect(targets[1]!.label).toBe("Pulkovo (LED)");
    expect(nextDeparture(russia.transport, "2027-02-03")).toBeNull();
  });
  it("has the Russian taxi line and emergency phrases", () => {
    expect(taxiPhrase("ru", [])?.local).toContain("по этому адресу");
    const list = emergencyPhrases("ru", []);
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(list.length).toBeLessThanOrEqual(15);
    expect(list.map((p) => p.english)).toContain("I don't speak Russian");
  });
  it("puts my own emergency phrases first and drops the bundled duplicate", () => {
    const mine = [{ english: "Help!", local: "На помощь!", translit: null }];
    const list = emergencyPhrases("ru", mine);
    expect(list[0]!.local).toBe("На помощь!");
    expect(list.filter((p) => p.english === "Help!")).toHaveLength(1);
    expect(emergencyPhrases("xx", [])).toEqual([]);
  });
});

describe("links", () => {
  it("builds map, SMS, WhatsApp and Telegram links", () => {
    expect(mapHref({ lat: 1, lng: 2 })).toBe("https://www.google.com/maps/search/?api=1&query=1,2");
    expect(mapHref({ address: "Nevsky 10", label: "Hotel" })).toContain("Hotel%2C%20Nevsky%2010");
    expect(mapHref({})).toBeNull();
    expect(locationSmsHref(55.1, 37.2, null, "I'm here:")).toMatch(/^sms:\?&body=/);
    expect(whatsappHref("+994 50 123 45 67")).toBe("https://wa.me/994501234567");
    expect(telegramHref("@my_name")).toBe("https://t.me/my_name");
    expect(telegramHref("x")).toBeNull();
  });
});
