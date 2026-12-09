import { describe, expect, it } from "vitest";
import { dayCost, foodPerDay, nightsBetween, sunTimes, walkLabel } from "@/lib/day-info";

const rates = { base: "AZN", rates: { RUB: 50 }, updatedAt: null, stale: false };

describe("day info", () => {
  it("gives local sunrise and sunset in the city's time zone", () => {
    const t = sunTimes(55.7558, 37.6173, "2027-01-10", "Europe/Moscow");
    expect(t && "sunrise" in t ? t.sunrise : null).toMatch(/^08:5\d$|^09:0\d$/);
    expect(t && "sunset" in t ? t.sunset : null).toMatch(/^16:\d\d$/);
  });

  it("knows polar night", () => {
    expect(sunTimes(78.22, 15.65, "2027-01-10", "Arctic/Longyearbyen")).toEqual({ polar: "night" });
  });

  it("spreads a city's planned food over its nights", () => {
    const ex = [
      { category: "food", city_id: "c1", kind: "planned", amount_base: 300 },
      { category: "food", city_id: "c1", kind: "actual", amount_base: 999 },
      { category: "food", city_id: "c2", kind: "planned", amount_base: 50 },
    ];
    expect(foodPerDay(ex, "c1", nightsBetween("2027-01-08", "2027-01-11"))).toBe(100);
    expect(foodPerDay(ex, "c3", 2)).toBeNull();
  });

  it("adds tickets in the base currency and the food budget", () => {
    const c = dayCost(
      [
        { cost_estimate: 1000, cost_currency: "RUB", ticket_price: 1500 },
        { cost_estimate: 10, cost_currency: "AZN" },
        { cost_estimate: 5, cost_currency: "XYZ" },
        { cost_estimate: null, cost_currency: null },
      ],
      40,
      "AZN",
      rates,
    );
    expect(c?.tickets).toBeCloseTo(40);
    expect(c?.total).toBeCloseTo(80);
    expect(c?.missing).toBe(1);
    expect(dayCost([], null, "AZN", rates)).toBeNull();
  });

  it("labels walking", () => {
    expect(walkLabel(3240)).toBe("3.2 km");
    expect(walkLabel(846)).toBe("850 m");
  });
});
