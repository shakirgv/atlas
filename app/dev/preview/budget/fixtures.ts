/**
 * Test trips for the Budget page: Russia Winter 2027 (one country, 19 estimates, AZN 3,500 budget, AZN 2,700
 * Russia cap) and World Tour 2037 (40 countries). Used by the unit tests and the /dev/preview/budget page.
 */
import { COUNTRIES } from "@/lib/countries";
import type { Expense, Trip } from "@/lib/types";

type Row = Partial<Expense> & { id: string; amount_base: number };

const expense = (r: Row): Expense =>
  ({
    trip_id: "ru",
    trip_country_id: "ru-1",
    city_id: null,
    kind: "planned",
    category: "other",
    date: "2027-01-08",
    title: null,
    amount: r.amount_base,
    currency: "AZN",
    fx_rate: 1,
    notes: null,
    payment_method: "card",
    wallet_id: null,
    user_id: "u",
    created_at: "2026-11-01T10:00:00Z",
    ...r,
  }) as Expense;

export const RUSSIA_TRIP = { id: "ru", title: "Russia Winter 2027", total_budget: 3500, start_date: "2027-01-08", end_date: "2027-01-18", status: "planned" } as Trip;

export const RUSSIA_COUNTRIES = [{ id: "ru-1", trip_id: "ru", name: "Russia", flag: "🇷🇺", country_code: "RU", code: "RU", budget: 2700, arrive_date: "2027-01-08", depart_date: "2027-01-18" }];

export const RUSSIA_CITIES = [
  { id: "msk", name: "Moscow", trip_country_id: "ru-1", arrive_date: "2027-01-08", depart_date: "2027-01-12" },
  { id: "spb", name: "St. Petersburg", trip_country_id: "ru-1", arrive_date: "2027-01-12", depart_date: "2027-01-15" },
  { id: "kzn", name: "Kazan", trip_country_id: "ru-1", arrive_date: "2027-01-15", depart_date: "2027-01-18" },
];

export const RUSSIA_HOME = "Baku";

/** 19 estimates, AZN 3,500 in all. The flights to and from Baku still sit under Russia, as before the migration. */
export const RUSSIA_EXPENSES: Expense[] = [
  expense({ id: "e1", title: "AZAL Baku → Moscow", category: "flights", amount_base: 420, date: "2027-01-08" }),
  expense({ id: "e2", title: "Kazan → Baku", category: "flights", amount_base: 380, date: "2027-01-18" }),
  expense({ id: "e3", title: "St. Petersburg → Kazan", category: "flights", amount_base: 150, date: "2027-01-15" }),
  expense({ id: "e4", title: "Sapsan Moscow → St. Petersburg", category: "transport", amount_base: 110, date: "2027-01-12" }),
  expense({ id: "e5", title: "Hotel Moscow", category: "accommodation", city_id: "msk", amount_base: 480, date: "2027-01-08" }),
  expense({ id: "e6", title: "Hotel St. Petersburg", category: "accommodation", city_id: "spb", amount_base: 360, date: "2027-01-12" }),
  expense({ id: "e7", title: "Hotel Kazan", category: "accommodation", city_id: "kzn", amount_base: 300, date: "2027-01-15" }),
  expense({ id: "e8", title: "Food ~55/day", category: "food", city_id: "msk", amount_base: 275, date: "2027-01-08" }),
  expense({ id: "e9", title: "Food", category: "food", city_id: "spb", amount_base: 200, date: "2027-01-12" }),
  expense({ id: "e10", title: "Food", category: "food", city_id: "kzn", amount_base: 180, date: "2027-01-15" }),
  expense({ id: "e11", title: "Metro and taxis", category: "transport", city_id: "msk", amount_base: 60, date: "2027-01-09" }),
  expense({ id: "e12", title: "Taxis", category: "transport", city_id: "spb", amount_base: 50, date: "2027-01-13" }),
  expense({ id: "e13", title: "Hermitage", category: "activities", city_id: "spb", amount_base: 40, date: "2027-01-13" }),
  expense({ id: "e14", title: "Bolshoi Theatre", category: "activities", city_id: "msk", amount_base: 180, date: "2027-01-10" }),
  expense({ id: "e15", title: "Kremlin", category: "activities", city_id: "msk", amount_base: 40, date: "2027-01-09" }),
  expense({ id: "e16", title: "Kazan Kremlin tour", category: "activities", city_id: "kzn", amount_base: 30, date: "2027-01-16" }),
  expense({ id: "e17", title: "Souvenirs", category: "shopping", amount_base: 100, date: "2027-01-17" }),
  expense({ id: "e18", title: "Travel insurance", category: "insurance", trip_country_id: null, amount_base: 40, date: "2026-12-20" }),
  expense({ id: "e19", title: "E-visa", category: "visa", amount_base: 105, date: "2026-12-15" }),
];

const CAPS = [10000, 5000, 20000, 15000];

export const WORLD_TRIP = { id: "wt", title: "World Tour 2037", total_budget: 400000, start_date: "2037-01-01", end_date: "2037-12-31", status: "planned" } as Trip;

/** 40 countries, every fifth with a cap; two over it once planned costs count. */
export const WORLD_COUNTRIES = COUNTRIES.filter((_, i) => i % 6 === 0)
  .slice(0, 40)
  .map((c, i) => ({ id: `w-${c.cca2}`, trip_id: "wt", name: c.name, flag: c.flag, country_code: c.cca2, code: c.cca2, budget: i % 5 === 0 ? CAPS[i % CAPS.length]! : null, arrive_date: null, depart_date: null }));

export const WORLD_EXPENSES: Expense[] = WORLD_COUNTRIES.flatMap((c, i) => [
  expense({ id: `${c.id}-p`, trip_id: "wt", trip_country_id: c.id, category: "accommodation", title: "Stay", amount_base: 1500 + ((i * 731) % 9000), date: "2037-03-01" }),
  expense({ id: `${c.id}-s`, trip_id: "wt", trip_country_id: c.id, kind: "actual", category: "food", title: "Food", amount_base: 200 + ((i * 377) % 3000), date: "2037-02-01" }),
]);
