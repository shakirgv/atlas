import { describe, expect, it } from "vitest";
import { climateForStay, type ClimateMonth } from "@/lib/climate";
import { daylight, formatDuration, midStay } from "@/lib/daylight";
import { documentSlots, slotCounts } from "@/lib/document-slots";
import { budgetBar, budgetTotals, categoryBreakdown, cityRows, itemsByCategory, localAmount } from "@/lib/country-budget";
import { countryPrep } from "@/lib/country-list";
import { isEssential, missingEssentials } from "@/lib/language/essentials";
import { cardsLabel, mergeCountryInfo } from "@/lib/country-info";
import type { EstimateGroup } from "@/lib/budget";
import type { Expense } from "@/lib/types";

const months: ClimateMonth[] = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tmin: i === 0 ? -10 : 10, tmax: i === 0 ? -2 : 20, precip: 50, wetDays: i === 0 ? 31 : 0 }));

describe("climate with numbers", () => {
  it("averages the stay's own days, month by month", () => {
    expect(climateForStay(months, "2027-01-30", "2027-02-02")).toEqual({ tmin: 0, tmax: 9, wetDays: 2, nights: 3 });
    expect(climateForStay(months, null, null)).toBeNull();
  });
  it("works out daylight on the device", () => {
    const moscowJune = daylight(55.75, 37.62, "2027-06-21");
    expect(moscowJune.minutes).toBeGreaterThan(17 * 60);
    expect(daylight(69.65, 18.96, "2027-12-21").minutes).toBe(0);
    expect(daylight(69.65, 18.96, "2027-06-21").minutes).toBe(1440);
    expect(formatDuration(545)).toBe("9 h 05 m");
    expect(midStay("2027-01-01", "2027-01-05")).toBe("2027-01-03");
  });
});

describe("budget", () => {
  const exp = (over: Partial<Expense>) => ({ id: Math.random().toString(), kind: "planned", category: "food", amount_base: 100, ...over }) as Expense;
  it("puts spent, estimated and the cap on one bar, red when the estimate is over", () => {
    const t = budgetTotals([exp({ kind: "actual", amount_base: 50 }), exp({ amount_base: 300 })], [], 200);
    expect(t).toEqual({ spent: 50, estimated: 300, cap: 200 });
    expect(budgetBar(t)).toEqual({ spent: 16.7, estimated: 83.3, cap: 66.7, over: true });
    expect(budgetBar({ spent: 0, estimated: 0, cap: 0 }).cap).toBeNull();
  });
  it("splits estimates by category, booked legs included", () => {
    const parts = categoryBreakdown([exp({ category: "visa", amount_base: 30 }), exp({ category: "accommodation", amount_base: 500 })], [{ key: "l", label: "", mode: "train", date: null, isReturn: false, fromHome: false, amount: 80, source: "booking", expenseId: null }]);
    expect(parts).toEqual([
      { category: "accommodation", total: 500 },
      { category: "transport", total: 80 },
      { category: "other", total: 30 },
    ]);
    expect(localAmount(10, 25.5, "RUB")).toBe("≈ 255 RUB");
    expect(localAmount(10, null, "RUB")).toBeNull();
  });
  it("builds the city table and the by-category view", () => {
    const e1 = exp({ category: "food", amount_base: 40 });
    const e2 = exp({ category: "fees", amount_base: 10 });
    const groups: EstimateGroup[] = [
      { cityId: "a", name: "Delhi", total: 50, categories: [{ category: "food", total: 40, items: [e1] }, { category: "fees", total: 10, items: [e2] }] },
      { cityId: null, name: "Country-level costs", total: 0, categories: [] },
    ];
    const [row] = cityRows(groups);
    expect(row).toMatchObject({ name: "Delhi", total: 50 });
    expect(row!.byColumn.food).toBe(40);
    expect(row!.byColumn.other).toBe(10);
    expect(itemsByCategory(groups).map((c) => [c.category, c.items[0]!.city])).toEqual([
      ["food", "Delhi"],
      ["fees", "Delhi"],
    ]);
  });
});

describe("required documents", () => {
  const doc = (id: string, type: string, extra: object = {}) => ({ id, type, title: id, expiry_date: null, issue_date: null, trip_id: "t", trip_country_id: "ru", ...extra });
  const base = { tripId: "t", tripCountryId: "ru", start: "2027-03-01", end: "2027-03-20", bookings: [], entry: null };
  it("lists passport, insurance, a ticket per leg, hotels and entry items", () => {
    const slots = documentSlots({
      ...base,
      documents: [doc("ins", "insurance", { issue_date: "2027-03-05", expiry_date: "2027-03-20" }), doc("Baku Moscow flight", "flight")],
      passport: doc("pp", "passport", { expiry_date: "2027-06-01", trip_id: null, trip_country_id: null }),
      legs: [
        { key: "in", label: "Baku → Moscow", bookingTitle: null, toName: "Moscow", fromName: "Baku" },
        { key: "out", label: "Kazan → Baku", bookingTitle: null, toName: "Baku", fromName: "Kazan" },
      ],
      bookings: [{ id: "h", type: "hotel", title: "Hotel Ukraina", document_id: null, trip_country_id: "ru" }],
      entry: { requirement_type: "e_visa", document_id: null, checklist: [{ id: "starter-passport", label: "Passport", done: false }, { id: "x", label: "Migration card", done: true }] },
    });
    expect(slots.map((s) => [s.key, s.done])).toEqual([
      ["passport", true],
      ["insurance", true],
      ["leg:in", true],
      ["leg:out", false],
      ["stay:h", false],
      ["visa", false],
      ["entry:x", true],
    ]);
    expect(slots[0]!.warning).toBe("Expires less than 6 months after the trip ends");
    expect(slots[1]!.warning).toBe("Doesn't cover all trip dates");
    expect(slotCounts(slots)).toEqual({ filled: 4, total: 7, missing: 3, warnings: 2 });
  });
  it("feeds the prep %", () => {
    const prep = countryPrep({ cities: 1, citiesPlanned: 1, entryVerified: true, estimates: true, documents: { filled: 1, total: 2 } });
    expect(prep.percent).toBe(88);
    expect(prep.open).toEqual([{ label: "Link documents", detail: "1 of 2" }]);
  });
});

describe("essentials", () => {
  it("fills Russian and Kazakh phrasebooks with what is missing", () => {
    expect(missingEssentials("ru", [])).toHaveLength(20);
    expect(missingEssentials("ru", [{ english: "hello" }, { english: "Thank you!" }])).toHaveLength(18);
    expect(missingEssentials("kk", []).find((p) => p.english === "Ten")).toMatchObject({ local_text: "Он", category: "Numbers" });
    expect(missingEssentials("xx", [])).toEqual([]);
    expect(isEssential("the bill please")).toBe(true);
  });
  it("gives Russia a payments baseline from my notes, and my edit wins", () => {
    const m = mergeCountryInfo("RU", null);
    expect(m.payments_cards).toEqual({ value: "no", edited: false });
    expect(m.payments_networks.value).toContain("Azerbaijani Visa and Mastercard cards don't work");
    expect(cardsLabel(m.payments_cards.value)).toBe("Not accepted, carry cash");
    expect(mergeCountryInfo("RU", { payments_cards: "limited" }).payments_cards).toEqual({ value: "limited", edited: true });
  });
});
