import { describe, expect, it } from "vitest";
import {
  BEFORE_TRIP,
  capBar,
  capSummary,
  cashNeeds,
  cashPlan,
  categoryLimitRows,
  categorySlices,
  categoryTotals,
  cityBars,
  continentBars,
  countryBars,
  defaultCategoryView,
  exchangeFee,
  parseCategoryLimits,
  perDayDecision,
  perDayRateIn,
  placesOf,
  planPayment,
  recentCombos,
  scopeOf,
  sortBars,
  summarizeBudget,
  titleCrossesBorder,
  todayAllowance,
  topWithOthers,
  TRANSIT,
  TRIP_WIDE,
  tripSpan,
  varianceOf,
  type BudgetRow,
} from "@/lib/budget";
import type { FxRates } from "@/lib/money";
import { RUSSIA_CITIES, RUSSIA_COUNTRIES, RUSSIA_EXPENSES, RUSSIA_HOME, RUSSIA_TRIP, WORLD_COUNTRIES, WORLD_EXPENSES, WORLD_TRIP } from "@/app/dev/preview/budget/fixtures";

const ctx = { places: placesOf(RUSSIA_CITIES, RUSSIA_COUNTRIES, RUSSIA_HOME) };
const russia = (today = "2026-12-10", withScopes = true) => summarizeBudget(RUSSIA_EXPENSES, [RUSSIA_TRIP], RUSSIA_COUNTRIES, { today, ctx: withScopes ? ctx : undefined });

describe("Russia Winter 2027: the headline numbers", () => {
  it("counts all 19 estimates as planned and nothing as spent", () => {
    const s = russia();
    expect(s.planned).toBe(3500);
    expect(s.spent).toBe(0);
    expect(s.committed).toBe(3500);
  });

  it("has nothing unallocated, not the whole budget", () => {
    expect(russia().unallocated).toBe(0);
    expect(russia().leftToSpend).toBe(3500);
  });

  it("spreads what is unallocated over every trip day before the trip", () => {
    const s = russia();
    expect(s.span.phase).toBe("before");
    expect(s.span.tripDays).toBe(11);
    expect(s.perDayRemaining).toBe(0);
    expect(s.avgSpentPerDay).toBeNull();
  });
});

describe("scopes", () => {
  it("moves flights to and from home into Getting there & back, keeping domestic ones in Russia", () => {
    const byId = (id: string) => scopeOf(RUSSIA_EXPENSES.find((e) => e.id === id)!, ctx);
    expect(byId("e1")).toBe(TRANSIT); // AZAL Baku → Moscow
    expect(byId("e2")).toBe(TRANSIT); // Kazan → Baku
    expect(byId("e3")).toBe("ru-1"); // St. Petersburg → Kazan
    expect(byId("e4")).toBe("ru-1"); // Sapsan Moscow → St. Petersburg
    expect(byId("e18")).toBe(TRIP_WIDE); // insurance with no country
  });

  it("keeps a saved scope over anything the title says", () => {
    const e = { ...RUSSIA_EXPENSES[0]!, scope: "country" } as BudgetRow;
    expect(scopeOf(e, ctx)).toBe("ru-1");
    expect(scopeOf({ ...e, scope: "trip" }, ctx)).toBe(TRIP_WIDE);
  });

  it("knows a border crossing only when both ends are known", () => {
    expect(titleCrossesBorder("Kazan → Baku", ctx.places)).toBe(true);
    expect(titleCrossesBorder("Kazan → Somewhere", ctx.places)).toBe(false);
    expect(titleCrossesBorder("Moscow -> St. Petersburg", ctx.places)).toBe(false);
  });

  it("matches a crossing leg label at the end of a title", () => {
    const e = { id: "x", kind: "planned", amount_base: 1, category: "flights", date: "2027-01-08", trip_country_id: "ru-1", title: "J2 8015 Baku → Moscow" } as BudgetRow;
    expect(scopeOf(e, { places: [], crossingLabels: ["Baku → Moscow"] })).toBe(TRANSIT);
  });
});

describe("country caps include planned costs", () => {
  it("shows Russia at 2,660 planned against 2,700 once the flights home are moved out", () => {
    const ru = russia().scopes.find((s) => s.key === "ru-1")!;
    expect(ru).toMatchObject({ spent: 0, planned: 2660, committed: 2660, cap: 2700, over: 0 });
  });

  it("shows AZN 800 over when every estimate sits under Russia", () => {
    const all = summarizeBudget(RUSSIA_EXPENSES.map((e) => ({ ...e, scope: "country", trip_country_id: "ru-1" })), [RUSSIA_TRIP], RUSSIA_COUNTRIES, { today: "2026-12-10", ctx });
    const ru = all.scopes.find((s) => s.key === "ru-1")!;
    expect(ru.over).toBe(800);
    expect(all.caps.overCount).toBe(1);
    expect(capBar(ru)).toMatchObject({ over: true, free: 0 });
  });

  it("explains costs outside any cap in one line", () => {
    expect(russia().caps.note).toEqual({ kind: "outsideCaps", amount: 840 });
    expect(russia().caps.unassigned).toBe(800);
  });

  it("says so when the caps add up to more than the trip budget", () => {
    const caps = capSummary([{ key: "a", kind: "country", name: "A", flag: "", countryCode: null, spent: 0, planned: 0, committed: 0, cap: 4000, over: 0 }], 3500);
    expect(caps.note).toEqual({ kind: "capsOverBudget", amount: 500 });
  });

  it("draws spent, planned and free space up to the cap marker", () => {
    expect(capBar({ spent: 1000, planned: 500, cap: 2000 })).toEqual({ spent: 50, planned: 25, free: 25, marker: 100, over: false, overFrom: null });
    expect(capBar({ spent: 0, planned: 3500, cap: 2700 }).marker).toBeCloseTo(77.1, 1);
  });
});

describe("trip span", () => {
  it("counts today among the days left during the trip", () => {
    expect(tripSpan("2027-01-08", "2027-01-18", "2027-01-10")).toMatchObject({ phase: "during", daysElapsed: 3, daysLeft: 9 });
  });
  it("has no days left after the trip", () => {
    expect(tripSpan("2027-01-08", "2027-01-18", "2027-02-01")).toMatchObject({ phase: "after", daysLeft: 0, daysElapsed: 11 });
  });

  it("works out the per-day figure during the trip from what is still unallocated", () => {
    const rows = [...RUSSIA_EXPENSES.slice(1), { ...RUSSIA_EXPENSES[0]!, kind: "actual", amount_base: 400 }];
    const s = summarizeBudget(rows, [RUSSIA_TRIP], RUSSIA_COUNTRIES, { today: "2027-01-10", ctx });
    expect(s.unallocated).toBe(20);
    expect(s.perDayRemaining).toBeCloseTo(20 / 9, 2);
    expect(s.avgSpentPerDay).toBeCloseTo(400 / 3, 2);
  });
});

describe("by category", () => {
  it("shows planned money before the trip, so the chart is never empty while estimates exist", () => {
    expect(defaultCategoryView("before")).toBe("planned");
    expect(defaultCategoryView("during")).toBe("both");
    expect(defaultCategoryView("after")).toBe("spent");
    const slices = categorySlices(categoryTotals(RUSSIA_EXPENSES), "planned");
    expect(slices[0]).toMatchObject({ category: "accommodation", value: 1140 });
    expect(slices.reduce((s, x) => s + x.value, 0)).toBe(3500);
  });
});

describe("category limits", () => {
  it("reads only positive amounts for known categories", () => {
    expect(parseCategoryLimits({ food: 500, nope: 3, shopping: -1, activities: "250" })).toEqual({ food: 500, activities: 250 });
  });
  it("puts the ones over their limit first", () => {
    const rows = categoryLimitRows(categoryTotals(RUSSIA_EXPENSES), { food: 600, activities: 500 });
    expect(rows[0]).toMatchObject({ category: "food", committed: 655, over: 55 });
    expect(rows[1]).toMatchObject({ category: "activities", over: 0 });
  });
});

describe("spending over time", () => {
  it("collapses costs before the trip into one point and ends on the budget", () => {
    const points = russia().timeline;
    expect(points[0]).toMatchObject({ date: BEFORE_TRIP, dayPlanned: 145, ideal: null });
    expect(points).toHaveLength(12);
    expect(points.at(-1)).toMatchObject({ cumPlanned: 3500, cumSpent: 0, ideal: 3500 });
  });
});

describe("country chart", () => {
  it("shows one country by city", () => {
    const bars = cityBars(RUSSIA_EXPENSES, RUSSIA_CITIES, "ru-1", ctx);
    expect(bars.map((b) => b.name)).toEqual(["Moscow", "St. Petersburg", "Kazan", "No city"]);
    expect(bars[0]!.committed).toBe(1035);
  });

  it("shows the top 10 of World Tour 2037 and folds the rest into Others", () => {
    const s = summarizeBudget(WORLD_EXPENSES, [WORLD_TRIP], WORLD_COUNTRIES, { today: "2036-06-01" });
    const bars = countryBars(s.scopes);
    expect(bars).toHaveLength(40);
    const { top, others } = topWithOthers(bars);
    expect(top).toHaveLength(10);
    expect(others?.children).toHaveLength(30);
    expect(others!.committed + top.reduce((a, b) => a + b.committed, 0)).toBeCloseTo(s.committed, 2);
  });

  it("rolls countries up into continents, keeping each country inside", () => {
    const s = summarizeBudget(WORLD_EXPENSES, [WORLD_TRIP], WORLD_COUNTRIES, { today: "2036-06-01" });
    const continents = continentBars(countryBars(s.scopes));
    expect(continents.length).toBeGreaterThan(2);
    expect(continents.length).toBeLessThanOrEqual(7);
    expect(continents.reduce((a, c) => a + (c.children?.length ?? 0), 0)).toBe(40);
  });

  it("sorts by name, spent or cap usage", () => {
    const rows = [
      { key: "a", name: "B", flag: "", planned: 0, spent: 5, committed: 50, cap: 100 },
      { key: "b", name: "A", flag: "", planned: 0, spent: 10, committed: 10, cap: 0 },
    ];
    expect(sortBars(rows, "name")[0]!.name).toBe("A");
    expect(sortBars(rows, "spent")[0]!.name).toBe("A");
    expect(sortBars(rows, "usage")[0]!.name).toBe("B");
  });
});

describe("per-day estimates", () => {
  it("reads the rate in a note", () => {
    expect(perDayRateIn("Food ~55/day")).toBe(55);
    expect(perDayRateIn("55 per day")).toBe(55);
    expect(perDayRateIn("Food per day")).toBe(0);
    expect(perDayRateIn("Food")).toBeNull();
  });

  it("converts only when the total is the rate times the days", () => {
    expect(perDayDecision({ kind: "planned", amount: 275, title: "Food ~55/day" }, 5)).toEqual({ convert: { rate: 55, days: 5 } });
    expect(perDayDecision({ kind: "planned", amount: 300, title: "Food ~55/day" }, 5)).toHaveProperty("flag");
    expect(perDayDecision({ kind: "planned", amount: 300, title: "Food" }, 5)).toBeNull();
  });
});

describe("mark as paid", () => {
  it("keeps the estimate to show the variance", () => {
    expect(planPayment(320, 342, false)).toEqual({ full: true, paidBase: 342, remainingBase: 0, variance: 22 });
    expect(varianceOf({ kind: "actual", amount_base: 342, estimate_amount_base: 320 })).toBe(22);
  });
  it("leaves the rest planned after a deposit", () => {
    expect(planPayment(480, 100, true)).toEqual({ full: false, paidBase: 100, remainingBase: 380, variance: null });
    expect(planPayment(480, 500, true).full).toBe(true);
  });
});

const RATES: FxRates = { base: "AZN", rates: { RUB: 55, USD: 0.588, EUR: 0.54 }, updatedAt: null, stale: false };

describe("cash plan", () => {
  const rows = [
    { id: "a", kind: "planned", amount_base: 1000, amount: 55000, currency: "RUB", category: "food", date: "2027-01-08", trip_country_id: "ru-1", payment_method: "card" },
    { id: "b", kind: "planned", amount_base: 240, amount: 240, currency: "AZN", category: "transport", date: "2027-01-08", trip_country_id: "ru-1", payment_method: "other" },
    { id: "c", kind: "planned", amount_base: 480, amount: 480, currency: "AZN", category: "accommodation", date: "2027-01-08", trip_country_id: "ru-1", payment_method: "card" },
  ] as BudgetRow[];

  it("counts usually-cash categories where cards don't work, in the local currency", () => {
    const needs = cashNeeds(rows, { noCardCountries: new Map([["ru-1", "RUB"]]), rates: RATES, baseCurrency: "AZN" });
    expect(needs).toEqual([{ currency: "RUB", amount: 68200, base: 1240 }]);
  });

  it("suggests USD and EUR to bring with the exchange margin", () => {
    const needs = cashNeeds(rows, { noCardCountries: new Map([["ru-1", "RUB"]]), rates: RATES, baseCurrency: "AZN" });
    const plan = cashPlan(needs, {}, { rates: RATES, baseCurrency: "AZN", marginPct: 3 });
    expect(plan.shortBase).toBe(1240);
    expect(plan.bring).toEqual([
      { currency: "USD", amount: 760 },
      { currency: "EUR", amount: 690 },
    ]);
  });

  it("needs nothing once the wallet holds enough", () => {
    const needs = [{ currency: "RUB", amount: 68000, base: 1240 }];
    expect(cashPlan(needs, { RUB: 70000 }, { rates: RATES, baseCurrency: "AZN", marginPct: 3 }).bring).toEqual([]);
  });
});

describe("exchange fee", () => {
  it("records what was given above the market rate", () => {
    // 100 USD for 8,800 RUB, when the market gives 9,000: 1 RUB = 1/90 USD.
    const fee = exchangeFee({ given: 100, received: 8800, market: 1 / 90, givenRateToBase: 1.7 })!;
    expect(fee.feeGiven).toBeCloseTo(2.22, 2);
    expect(fee.feeBase).toBeCloseTo(3.78, 2);
    expect(fee.pct).toBe(2.2);
  });
  it("is zero when the rate was better than the market", () => {
    expect(exchangeFee({ given: 100, received: 9100, market: 1 / 90, givenRateToBase: 1.7 })!.feeGiven).toBe(0);
  });
});

describe("today", () => {
  const span = tripSpan("2027-01-08", "2027-01-18", "2027-01-10");
  const day = (date: string, amount_base: number) => ({ id: date + amount_base, kind: "actual", amount_base, category: "food", date, trip_country_id: "ru-1" }) as BudgetRow;

  it("is the free money over the days left, today included", () => {
    const t = todayAllowance([day("2027-01-10", 42)], 1000, span, "2027-01-10")!;
    expect(t.allowance).toBeCloseTo(1000 / 9, 2);
    expect(t.spentToday).toBe(42);
  });

  it("says what was left from yesterday", () => {
    const t = todayAllowance([day("2027-01-09", 50)], 1000, span, "2027-01-10")!;
    expect(t.carryOver).toBe(50);
  });

  it("is not shown before the trip", () => {
    expect(todayAllowance([], 1000, tripSpan("2027-01-08", "2027-01-18", "2026-12-01"), "2026-12-01")).toBeNull();
  });
});

describe("recent combos", () => {
  it("offers the most used category and city first", () => {
    const rows = [
      { id: "1", kind: "actual", amount_base: 1, category: "food", city_id: "msk", date: "2027-01-09", trip_country_id: "ru-1", payment_method: "cash", wallet_id: "w", created_at: "2027-01-09T10:00:00Z" },
      { id: "2", kind: "actual", amount_base: 1, category: "food", city_id: "msk", date: "2027-01-09", trip_country_id: "ru-1", payment_method: "cash", wallet_id: "w", created_at: "2027-01-09T11:00:00Z" },
      { id: "3", kind: "actual", amount_base: 1, category: "transport", city_id: "msk", date: "2027-01-09", trip_country_id: "ru-1", payment_method: "card", created_at: "2027-01-09T12:00:00Z" },
    ] as BudgetRow[];
    const combos = recentCombos(rows);
    expect(combos[0]).toMatchObject({ category: "food", cityId: "msk", walletId: "w" });
    expect(combos).toHaveLength(2);
  });
});
