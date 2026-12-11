import { describe, expect, it } from "vitest";
import { canRate, derivedStatus, plannedBecause, scheduleLabel, visitCheck, type PlaceDayRef } from "@/lib/place-status";
import { costCurrency, costLine, costParts, toBase } from "@/lib/place-money";
import { addMinutes } from "@/lib/place-list";

const day = (n: number, date: string | null, time: string | null = null, id = `d${n}`): PlaceDayRef => ({ itemId: `i${n}`, dayId: id, tripCountryId: "c", dayNumber: n, date, startTime: time });

describe("derivedStatus", () => {
  it("is Planned on a day and Want to go on none", () => {
    expect(derivedStatus("want", true)).toBe("planned");
    expect(derivedStatus("planned", false)).toBe("want");
    expect(derivedStatus("planned", true)).toBe("planned");
  });
  it("never touches Visited", () => {
    expect(derivedStatus("visited", true)).toBe("visited");
    expect(derivedStatus("visited", false)).toBe("visited");
  });
});

describe("schedule labels", () => {
  it("names the first day with its time", () => {
    expect(scheduleLabel([day(5, null), day(2, null, "10:00:00")])).toBe("Day 2 · 10:00");
    expect(scheduleLabel([day(3, null)])).toBe("Day 3");
    expect(scheduleLabel([])).toBeNull();
  });
  it("says why a place is Planned", () => {
    expect(plannedBecause([day(2, null)])).toBe("Planned because it's on Day 2");
    expect(plannedBecause([day(2, null), day(5, null), day(2, null)])).toBe("Planned because it's on Days 2 and 5");
    expect(plannedBecause([day(1, null), day(2, null), day(4, null)])).toBe("Planned because it's on Days 1, 2, and 4");
  });
});

describe("visitCheck", () => {
  const today = "2027-02-10";
  it("asks once every planned day has passed", () => {
    expect(visitCheck("planned", [day(2, "2027-02-05")], today)?.dayNumber).toBe(2);
    expect(visitCheck("planned", [day(2, "2027-02-05"), day(4, "2027-02-08")], today)?.dayNumber).toBe(4);
  });
  it("waits while another day is ahead, today included", () => {
    expect(visitCheck("planned", [day(2, "2027-02-05"), day(6, "2027-02-12")], today)).toBeNull();
    expect(visitCheck("planned", [day(2, today)], today)).toBeNull();
    expect(visitCheck("planned", [day(2, null)], today)).toBeNull();
  });
  it("only asks about Planned places", () => {
    expect(visitCheck("visited", [day(2, "2027-02-05")], today)).toBeNull();
    expect(visitCheck("want", [day(2, "2027-02-05")], today)).toBeNull();
  });
});

it("rates only visited places", () => {
  expect(canRate("visited")).toBe(true);
  expect(canRate("planned")).toBe(false);
  expect(canRate("want")).toBe(false);
});

describe("place money", () => {
  const rates = { base: "AZN", rates: { AZN: 1, INR: 50, USD: 0.6 }, updatedAt: null, stale: false };
  it("shows the original and the base equivalent", () => {
    const p = costParts({ cost_estimate: 600, cost_currency: "INR" }, "AZN", rates);
    expect(p?.base).toBe("≈ AZN 12");
    expect(costLine(p)).toContain(" · ≈ AZN 12");
  });
  it("shows only the original without a rate", () => {
    const p = costParts({ cost_estimate: 600, cost_currency: "INR" }, "AZN", null);
    expect(p?.base).toBeNull();
    expect(p?.baseValue).toBeNull();
    expect(costParts({ cost_estimate: 5, cost_currency: "XXX" }, "AZN", rates)?.base).toBeNull();
  });
  it("adds nothing when the cost is already in the base currency", () => {
    expect(costParts({ cost_estimate: 20, cost_currency: "AZN" }, "AZN", rates)?.base).toBeNull();
    expect(toBase(20, "AZN", "AZN", null)).toBe(20);
  });
  it("has no parts without a cost, and defaults the currency to the country's", () => {
    expect(costParts({ cost_estimate: null, cost_currency: null }, "AZN", rates)).toBeNull();
    expect(costCurrency({ cost_currency: null, country_code: "IN" }, "AZN")).toBe("INR");
    expect(costCurrency({ cost_currency: "USD", country_code: "IN" }, "AZN")).toBe("USD");
  });
});

it("adds minutes to a start time", () => {
  expect(addMinutes("10:00", 90)).toBe("11:30");
  expect(addMinutes("23:00", 120)).toBe("23:59");
});
