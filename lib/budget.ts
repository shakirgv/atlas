import { tr } from "@/lib/i18n";
/**
 * All budget math in one place. Pure: server, browser and tests. Every amount is in the base currency
 * (amount_base) unless a name says otherwise.
 *
 *  - Trip budget: the one main number for the trip.
 *  - Country caps: optional limits per country, plus "Getting there & back". Parts of the trip budget.
 *  - Planned: estimates not paid yet and not cancelled.
 *  - Spent: paid expenses.
 *  - Committed = Spent + Planned.
 *  - Unallocated = Trip budget − Committed (negative = over-planned).
 *  - Left to spend = Trip budget − Spent.
 *  - Per day (remaining) = Unallocated / the trip days still to come (all of them before the trip).
 */
import { continentOfCountry, SEVEN_CONTINENTS, type Continent } from "@/lib/continents";
import { matchesName } from "@/lib/normalize-name";
import { rateToBase, round2, type FxRates } from "@/lib/money";
import { stayDates } from "@/lib/stay";
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory, type Trip } from "@/lib/types";
import { compareText } from "@/lib/format";

// ---------------------------------------------------------------------------
// Rows and scopes
// ---------------------------------------------------------------------------

/** The pseudo-scope for cross-border transport: legs between countries, and to or from home. */
export const TRANSIT = "transit";
/** The pseudo-scope for costs that belong to the whole trip, such as insurance. */
export const TRIP_WIDE = "trip";
export type PseudoScope = typeof TRANSIT | typeof TRIP_WIDE;
/** A trip country id, or one of the two pseudo-scopes. */
export type ScopeKey = string;

/** The fields the math reads; every other field of an expense is ignored. */
export type BudgetRow = Pick<Expense, "id" | "kind" | "amount_base" | "category" | "date" | "trip_country_id"> &
  Partial<Pick<Expense, "city_id" | "title" | "trip_id" | "payment_method" | "currency" | "amount" | "wallet_id" | "created_at">> & {
    scope?: string | null;
    cancelled_at?: string | null;
    estimate_amount_base?: number | string | null;
    estimate_id?: string | null;
    booking_id?: string | null;
    per_day_rate?: number | string | null;
    per_day_days?: number | null;
  };

const num = (v: number | string | null | undefined) => Number(v ?? 0) || 0;
const sumOf = (rows: BudgetRow[]) => round2(rows.reduce((s, e) => s + num(e.amount_base), 0));

export const isCancelled = (e: Pick<BudgetRow, "cancelled_at">) => Boolean(e.cancelled_at);
export const isPlanned = (e: BudgetRow) => e.kind === "planned" && !isCancelled(e);
export const isSpent = (e: BudgetRow) => e.kind === "actual" && !isCancelled(e);

/** A place a title or booking can name: a trip city (with its country) or home. */
export type PlaceRef = { name: string; countryId: string | null; home?: boolean };

export type ScopeContext = {
  places: PlaceRef[];
  /** Labels of legs that cross a border or touch home, e.g. "Baku → Moscow". */
  crossingLabels?: string[];
  /** Bookings an expense may be linked to, with where they leave from and arrive. */
  bookings?: { id: string; from_label?: string | null; to_label?: string | null; from_city?: string | null }[];
};

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The place whose name is in this text, the longest name first ("St. Petersburg" before "Petersburg"). */
function placeIn(text: string | null | undefined, places: PlaceRef[]): PlaceRef | null {
  if (!text) return null;
  const t = ` ${fold(text)} `;
  let best: PlaceRef | null = null;
  for (const p of places) {
    const n = fold(p.name);
    if (n && t.includes(` ${n} `) && (!best || n.length > fold(best.name).length)) best = p;
  }
  return best;
}

const ARROW = /\s*(?:→|->|–>|—>|⇒|➝|➔)\s*/;

/** True when the two ends are in different countries or one of them is home. Unknown ends prove nothing. */
function crossesBorder(from: PlaceRef | null, to: PlaceRef | null) {
  if (!from || !to) return false;
  if (from.home || to.home) return !(from.home && to.home);
  return from.countryId !== to.countryId;
}

/** "Kazan → Baku" or "AZAL Baku → Moscow" crosses a border; "St. Petersburg → Kazan" doesn't. */
export function titleCrossesBorder(title: string | null | undefined, places: PlaceRef[]) {
  if (!title) return false;
  const parts = title.split(ARROW);
  if (parts.length !== 2) return false;
  return crossesBorder(placeIn(parts[0], places), placeIn(parts[1], places));
}

const TRANSPORT_CATEGORIES = new Set(["flights", "transport"]);

/** Whether an expense with no scope saved yet is cross-border transport. */
export function looksLikeTransit(e: BudgetRow, ctx: ScopeContext) {
  if (!TRANSPORT_CATEGORIES.has(e.category)) return false;
  const title = e.title ? fold(e.title) : "";
  if (title && ctx.crossingLabels?.some((l) => title === fold(l) || title.endsWith(` ${fold(l)}`))) return true;
  if (titleCrossesBorder(e.title, ctx.places)) return true;
  const b = e.booking_id ? ctx.bookings?.find((x) => x.id === e.booking_id) : null;
  if (b) return crossesBorder(placeIn(b.from_city ?? b.from_label, ctx.places), placeIn(b.to_label, ctx.places));
  return false;
}

/** Where an expense counts: its saved scope, else what its title and booking say, else its country. */
export function scopeOf(e: BudgetRow, ctx: ScopeContext = { places: [] }): ScopeKey {
  if (e.scope === TRANSIT) return TRANSIT;
  if (e.scope === TRIP_WIDE) return TRIP_WIDE;
  if (e.scope === "country") return e.trip_country_id ?? TRIP_WIDE;
  if (looksLikeTransit(e, ctx)) return TRANSIT;
  return e.trip_country_id ?? TRIP_WIDE;
}

/** The scope to save for an expense that has none yet; null when its country already says it all. */
export function scopeToSave(e: BudgetRow, ctx: ScopeContext): "transit" | "trip" | "country" | null {
  if (e.scope) return null;
  const s = scopeOf(e, ctx);
  return s === TRANSIT ? "transit" : s === TRIP_WIDE ? "trip" : "country";
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const diffDays = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
const addDay = (iso: string, n: number) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);

export type TripPhase = "undated" | "before" | "during" | "after";

export type TripSpan = { start: string | null; end: string | null; phase: TripPhase; tripDays: number; daysUntilStart: number; daysElapsed: number; daysLeft: number };

/** Where today is in the trip. `daysLeft` counts today during the trip, and every day before it. */
export function tripSpan(start: string | null, end: string | null, today: string): TripSpan {
  if (!start) return { start: null, end, phase: "undated", tripDays: 0, daysUntilStart: 0, daysElapsed: 0, daysLeft: 0 };
  const last = end && end >= start ? end : start;
  const tripDays = diffDays(start, last) + 1;
  if (today < start) return { start, end: last, phase: "before", tripDays, daysUntilStart: diffDays(today, start), daysElapsed: 0, daysLeft: tripDays };
  if (today > last) return { start, end: last, phase: "after", tripDays, daysUntilStart: 0, daysElapsed: tripDays, daysLeft: 0 };
  return { start, end: last, phase: "during", tripDays, daysUntilStart: 0, daysElapsed: diffDays(start, today) + 1, daysLeft: diffDays(today, last) + 1 };
}

// ---------------------------------------------------------------------------
// The headline numbers
// ---------------------------------------------------------------------------

export type Headline = {
  totalBudget: number;
  spent: number;
  planned: number;
  committed: number;
  unallocated: number;
  leftToSpend: number;
  /** Null without a budget, without dates, or after the trip. */
  perDayRemaining: number | null;
  /** Only once the trip has started. */
  avgSpentPerDay: number | null;
};

export function headline(rows: BudgetRow[], totalBudget: number, span: TripSpan): Headline {
  const spent = sumOf(rows.filter(isSpent));
  const planned = sumOf(rows.filter(isPlanned));
  const committed = round2(spent + planned);
  const unallocated = round2(totalBudget - committed);
  const perDayRemaining = totalBudget > 0 && span.daysLeft > 0 ? round2(unallocated / span.daysLeft) : null;
  const avgSpentPerDay = span.phase === "during" || span.phase === "after" ? round2(spent / Math.max(1, span.daysElapsed)) : null;
  return { totalBudget, spent, planned, committed, unallocated, leftToSpend: round2(totalBudget - spent), perDayRemaining, avgSpentPerDay };
}

// ---------------------------------------------------------------------------
// Scopes and caps
// ---------------------------------------------------------------------------

export type ScopeTotals = {
  key: ScopeKey;
  kind: "country" | "transit" | "trip";
  name: string;
  flag: string;
  countryCode: string | null;
  spent: number;
  planned: number;
  committed: number;
  /** 0 = no cap. */
  cap: number;
  /** How far committed goes past the cap; 0 when it doesn't, or there is no cap. */
  over: number;
};

export type CountryRef = { id: string; name: string; flag: string; country_code?: string | null; budget?: number | string | null };

export const SCOPE_NAMES: Record<PseudoScope, string> = {
  get transit() { return tr("budget.scopes.transit"); },
  get trip() { return tr("budget.scopes.trip"); },
};

/** Every country of the trip in route order, then "Getting there & back" and "Trip-wide". */
export function scopeTotals(rows: BudgetRow[], countries: CountryRef[], ctx: ScopeContext = { places: [] }, transitCap = 0): ScopeTotals[] {
  const by = new Map<ScopeKey, { spent: number; planned: number }>();
  for (const e of rows) {
    if (isCancelled(e)) continue;
    const k = scopeOf(e, ctx);
    const t = by.get(k) ?? { spent: 0, planned: 0 };
    if (e.kind === "actual") t.spent += num(e.amount_base);
    else t.planned += num(e.amount_base);
    by.set(k, t);
  }
  const make = (key: ScopeKey, kind: ScopeTotals["kind"], name: string, flag: string, countryCode: string | null, cap: number): ScopeTotals => {
    const t = by.get(key) ?? { spent: 0, planned: 0 };
    const spent = round2(t.spent);
    const planned = round2(t.planned);
    const committed = round2(spent + planned);
    return { key, kind, name, flag, countryCode, spent, planned, committed, cap, over: cap > 0 ? round2(Math.max(0, committed - cap)) : 0 };
  };
  const known = new Set(countries.map((c) => c.id));
  // Costs of a country since removed from the trip count as trip-wide.
  for (const [k, t] of [...by]) {
    if (k === TRANSIT || k === TRIP_WIDE || known.has(k)) continue;
    const w = by.get(TRIP_WIDE) ?? { spent: 0, planned: 0 };
    by.set(TRIP_WIDE, { spent: w.spent + t.spent, planned: w.planned + t.planned });
    by.delete(k);
  }
  return [
    ...countries.map((c) => make(c.id, "country", c.name, c.flag, c.country_code?.trim() || null, num(c.budget))),
    make(TRANSIT, "transit", SCOPE_NAMES.transit, "", null, num(transitCap)),
    make(TRIP_WIDE, "trip", SCOPE_NAMES.trip, "", null, 0),
  ];
}

export type CapSummary = {
  /** Scopes with a cap: the ones over it first, then by how much of the cap is used. */
  rows: ScopeTotals[];
  sumOfCaps: number;
  /** Trip budget the caps leave free; 0 when they cover it or more. */
  unassigned: number;
  /** Committed in scopes that have no cap. */
  outsideCaps: number;
  overCount: number;
  overTotal: number;
  /** One line under the card, or null when the caps and the budget agree. */
  note: { kind: "capsOverBudget"; amount: number } | { kind: "outsideCaps"; amount: number } | null;
};

const usage = (s: ScopeTotals) => (s.cap > 0 ? s.committed / s.cap : 0);

export function capSummary(scopes: ScopeTotals[], totalBudget: number): CapSummary {
  const rows = scopes.filter((s) => s.cap > 0).sort((a, b) => Number(b.over > 0) - Number(a.over > 0) || usage(b) - usage(a));
  const sumOfCaps = round2(rows.reduce((s, r) => s + r.cap, 0));
  const outsideCaps = round2(scopes.filter((s) => s.cap <= 0).reduce((s, r) => s + r.committed, 0));
  const over = rows.filter((r) => r.over > 0);
  let note: CapSummary["note"] = null;
  if (rows.length && totalBudget > 0 && sumOfCaps > totalBudget) note = { kind: "capsOverBudget", amount: round2(sumOfCaps - totalBudget) };
  else if (rows.length && outsideCaps > 0) note = { kind: "outsideCaps", amount: outsideCaps };
  return {
    rows,
    sumOfCaps,
    unassigned: totalBudget > 0 ? round2(Math.max(0, totalBudget - sumOfCaps)) : 0,
    outsideCaps,
    overCount: over.length,
    overTotal: round2(over.reduce((s, r) => s + r.over, 0)),
    note,
  };
}

/**
 * Widths (0–100) for a cap bar: spent, planned beyond it, free space, and where the cap sits. The scale
 * is the larger of the cap and what is committed, so an overrun runs past the marker and stays visible.
 */
export function capBar(s: Pick<ScopeTotals, "spent" | "planned" | "cap">) {
  const committed = s.spent + s.planned;
  const scale = Math.max(s.cap, committed, 1);
  const pct = (n: number) => Math.round((n / scale) * 1000) / 10;
  const spent = pct(s.spent);
  const planned = pct(s.planned);
  const marker = s.cap > 0 ? pct(s.cap) : null;
  const over = s.cap > 0 && committed > s.cap;
  return { spent, planned, free: over ? 0 : Math.max(0, 100 - spent - planned), marker, over, overFrom: over ? marker : null };
}

// ---------------------------------------------------------------------------
// Old-style per-country rows (dashboard, AI tools) and the countries list helpers
// ---------------------------------------------------------------------------

export type CountryBudget = { id: string; name: string; flag: string; actual: number; planned: number; cap: number };

/** What the caps add up to, whatever total the trip itself has. */
export function totalOfCaps(byCountry: Pick<CountryBudget, "cap">[]) {
  return byCountry.reduce((s, c) => s + c.cap, 0);
}

/** Countries with a cap, closest to going over first (planned included), so a short list shows what needs attention. */
export function cappedCountries<T extends Pick<CountryBudget, "actual" | "planned" | "cap">>(byCountry: T[]) {
  const use = (c: T) => (c.actual + c.planned) / c.cap;
  return byCountry.filter((c) => c.cap > 0).sort((a, b) => use(b) - use(a));
}

/** Every country whose name matches, capped or not, so "no cap yet" is an answer too. */
export function searchCountryBudgets<T extends { name: string }>(byCountry: T[], query: string) {
  return byCountry.filter((c) => matchesName(c.name, query));
}

export type EstimateCategory = { category: ExpenseCategory; total: number; items: Expense[] };
export type EstimateGroup = { cityId: string | null; name: string; total: number; categories: EstimateCategory[] };

/**
 * A country's estimates by city, then category. Every city gets a group so it can take a first estimate.
 * The last group holds costs that belong to no city, such as international flights, or to a city since removed.
 */
export function estimateGroups(expenses: Expense[], cities: { id: string; name: string }[]): EstimateGroup[] {
  const planned = expenses.filter((e) => isPlanned(e));
  const known = new Set(cities.map((c) => c.id));
  const group = (cityId: string | null, name: string, rows: Expense[]): EstimateGroup => ({
    cityId,
    name,
    total: rows.reduce((s, e) => s + Number(e.amount_base), 0),
    categories: EXPENSE_CATEGORIES.flatMap((category) => {
      const items = rows.filter((e) => e.category === category);
      return items.length ? [{ category, total: items.reduce((s, e) => s + Number(e.amount_base), 0), items }] : [];
    }),
  });
  return [
    ...cities.map((c) => group(c.id, c.name, planned.filter((e) => e.city_id === c.id))),
    group(null, tr("countries.budgetTab.countryCosts"), planned.filter((e) => !e.city_id || !known.has(e.city_id))),
  ];
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export type CategoryTotals = { category: ExpenseCategory; actual: number; planned: number };

export function categoryTotals(rows: BudgetRow[]): CategoryTotals[] {
  return EXPENSE_CATEGORIES.map((category) => ({
    category,
    actual: sumOf(rows.filter((e) => isSpent(e) && e.category === category)),
    planned: sumOf(rows.filter((e) => isPlanned(e) && e.category === category)),
  }));
}

export type CategoryView = "planned" | "spent" | "both";

/** Planned before the trip, both during it, spent after it. */
export function defaultCategoryView(phase: TripPhase): CategoryView {
  return phase === "during" ? "both" : phase === "after" ? "spent" : "planned";
}

export function categorySlices(totals: CategoryTotals[], view: CategoryView) {
  const value = (c: CategoryTotals) => (view === "planned" ? c.planned : view === "spent" ? c.actual : c.planned + c.actual);
  const rows = totals.map((c) => ({ category: c.category, value: round2(value(c)) })).filter((c) => c.value > 0);
  const total = rows.reduce((s, c) => s + c.value, 0);
  return rows.sort((a, b) => b.value - a.value).map((r) => ({ ...r, share: total ? Math.round((r.value / total) * 1000) / 10 : 0 }));
}

export type CategoryLimits = Partial<Record<ExpenseCategory, number>>;

/** Reads `trips.category_limits`, dropping anything that isn't a positive amount for a known category. */
export function parseCategoryLimits(json: unknown): CategoryLimits {
  if (!json || typeof json !== "object") return {};
  const out: CategoryLimits = {};
  for (const c of EXPENSE_CATEGORIES) {
    const v = Number((json as Record<string, unknown>)[c]);
    if (Number.isFinite(v) && v > 0) out[c] = round2(v);
  }
  return out;
}

export type LimitRow = { category: ExpenseCategory; spent: number; planned: number; committed: number; limit: number; over: number };

/** One row per category with a limit, the ones over it first. */
export function categoryLimitRows(totals: CategoryTotals[], limits: CategoryLimits): LimitRow[] {
  return totals
    .flatMap((c) => {
      const limit = limits[c.category];
      if (!limit) return [];
      const committed = round2(c.actual + c.planned);
      return [{ category: c.category, spent: c.actual, planned: c.planned, committed, limit, over: round2(Math.max(0, committed - limit)) }];
    })
    .sort((a, b) => b.over - a.over || b.committed / b.limit - a.committed / a.limit);
}

// ---------------------------------------------------------------------------
// Spending over time
// ---------------------------------------------------------------------------

export const BEFORE_TRIP = "before";

export type TimelinePoint = {
  /** An ISO date, or BEFORE_TRIP for everything dated before the trip starts. */
  date: string;
  dayPlanned: number;
  daySpent: number;
  /** Everything committed by this day: what is spent plus what is planned. */
  cumPlanned: number;
  cumSpent: number;
  /** The budget spread evenly across the trip days, up to this day. Null before the trip. */
  ideal: number | null;
};

/**
 * One point per trip day, plus a "Before trip" point for bookings and estimates dated earlier. Costs dated
 * after the trip fall on its last day. Without trip dates, the dates of the expenses make the range.
 */
export function timeline(rows: BudgetRow[], span: Pick<TripSpan, "start" | "end">, totalBudget: number): TimelinePoint[] {
  const live = rows.filter((e) => !isCancelled(e));
  const dates = live.map((e) => e.date).sort();
  const start = span.start ?? dates[0];
  const end = span.end ?? dates.at(-1);
  if (!start || !end) return [];
  const days = stayDates(start, end < start ? start : end);
  const slot = (d: string) => (d < start ? BEFORE_TRIP : d > days.at(-1)! ? days.at(-1)! : d);
  const plan = new Map<string, number>();
  const spent = new Map<string, number>();
  for (const e of live) {
    const k = slot(e.date);
    const v = num(e.amount_base);
    plan.set(k, (plan.get(k) ?? 0) + v);
    if (e.kind === "actual") spent.set(k, (spent.get(k) ?? 0) + v);
  }
  const keys = plan.has(BEFORE_TRIP) ? [BEFORE_TRIP, ...days] : days;
  let cp = 0;
  let cs = 0;
  return keys.map((date) => {
    const dp = round2(plan.get(date) ?? 0);
    const ds = round2(spent.get(date) ?? 0);
    cp += dp;
    cs += ds;
    const i = date === BEFORE_TRIP ? -1 : days.indexOf(date);
    return { date, dayPlanned: dp, daySpent: ds, cumPlanned: round2(cp), cumSpent: round2(cs), ideal: i >= 0 && totalBudget > 0 && span.start ? round2((totalBudget * (i + 1)) / days.length) : null };
  });
}

// ---------------------------------------------------------------------------
// Charts that scale: cities for one country, top 10 + Others, continents
// ---------------------------------------------------------------------------

export type BarRow = { key: string; name: string; flag: string; planned: number; spent: number; committed: number; cap: number; continent?: Continent | null; children?: BarRow[] };

const toBar = (s: ScopeTotals): BarRow => ({ key: s.key, name: s.name, flag: s.flag, planned: s.planned, spent: s.spent, committed: s.committed, cap: s.cap, continent: continentOfCountry(s.countryCode) });

export const TOP_COUNTRIES = 10;

export const continentOfScope = (s: Pick<ScopeTotals, "countryCode">) => continentOfCountry(s.countryCode);
export const GROUPED_MAX = 12;

export type CountryChartMode = "city" | "country" | "continent";

/** Countries that have money or a cap, biggest commitment first. */
export function countryBars(scopes: ScopeTotals[]): BarRow[] {
  return scopes
    .filter((s) => s.kind === "country" && (s.committed > 0 || s.cap > 0))
    .map(toBar)
    .sort((a, b) => b.committed - a.committed);
}

/** Pseudo-scopes with money, for the end of any chart. */
export function pseudoBars(scopes: ScopeTotals[]): BarRow[] {
  return scopes.filter((s) => s.kind !== "country" && s.committed > 0).map(toBar);
}

/** The first `n` rows, and the rest folded into "Others (N countries)". */
export function topWithOthers(rows: BarRow[], n = TOP_COUNTRIES): { top: BarRow[]; others: BarRow | null } {
  if (rows.length <= n) return { top: rows, others: null };
  const rest = rows.slice(n);
  const add = (k: "planned" | "spent" | "committed") => round2(rest.reduce((s, r) => s + r[k], 0));
  return { top: rows.slice(0, n), others: { key: "others", name: tr("lib.budget.others", { restCount: rest.length }), flag: "", planned: add("planned"), spent: add("spent"), committed: add("committed"), cap: 0, children: rest } };
}

/** The countries rolled up into the seven continents, each with its countries inside. Empty continents left out. */
export function continentBars(rows: BarRow[]): BarRow[] {
  return SEVEN_CONTINENTS.flatMap((c) => {
    const children = rows.filter((r) => r.continent === c);
    if (!children.length) return [];
    const add = (k: "planned" | "spent" | "committed" | "cap") => round2(children.reduce((s, r) => s + r[k], 0));
    return [{ key: `continent:${c}`, name: c, flag: "", planned: add("planned"), spent: add("spent"), committed: add("committed"), cap: add("cap"), continent: c, children }];
  }).sort((a, b) => b.committed - a.committed);
}

/** A one-country trip: its cities in route order, its costs with no city, then the pseudo-scopes. */
export function cityBars(rows: BudgetRow[], cities: { id: string; name: string; trip_country_id: string }[], countryId: string, ctx: ScopeContext = { places: [] }): BarRow[] {
  const own = rows.filter((e) => !isCancelled(e) && scopeOf(e, ctx) === countryId);
  const bar = (key: string, name: string, list: BudgetRow[]): BarRow => {
    const spent = sumOf(list.filter((e) => e.kind === "actual"));
    const planned = sumOf(list.filter((e) => e.kind !== "actual"));
    return { key, name, flag: "", planned, spent, committed: round2(spent + planned), cap: 0 };
  };
  const list = cities.filter((c) => c.trip_country_id === countryId);
  const ids = new Set(list.map((c) => c.id));
  const out = list.map((c) => bar(c.id, c.name, own.filter((e) => e.city_id === c.id)));
  const rest = own.filter((e) => !e.city_id || !ids.has(e.city_id));
  if (rest.length) out.push(bar(`${countryId}:none`, tr("itinerary.day.noCity"), rest));
  return out.filter((b) => b.committed > 0);
}

export type CountrySort = "committed" | "spent" | "usage" | "name";

export function sortBars(rows: BarRow[], by: CountrySort): BarRow[] {
  const usageOf = (r: BarRow) => (r.cap > 0 ? r.committed / r.cap : -1);
  const cmp: Record<CountrySort, (a: BarRow, b: BarRow) => number> = {
    committed: (a, b) => b.committed - a.committed,
    spent: (a, b) => b.spent - a.spent,
    usage: (a, b) => usageOf(b) - usageOf(a),
    name: (a, b) => compareText(a.name, b.name),
  };
  return [...rows].sort(cmp[by]);
}

// ---------------------------------------------------------------------------
// Per-day estimates
// ---------------------------------------------------------------------------

export const perDayTotal = (rate: number, days: number) => round2(rate * days);

/** "~55/day", "55/day", "55 per day", "per day 55": the daily rate in a note, else null. "per day" alone gives 0. */
export function perDayRateIn(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.match(/~?\s*(\d+(?:[.,]\d+)?)\s*(?:[A-Za-z₼$€£₽]{0,3})\s*(?:\/\s*day|per\s+day|a\s+day)\b/i) ?? text.match(/per\s+day\s*[:\-]?\s*~?\s*(\d+(?:[.,]\d+)?)/i);
  if (m) return Number(m[1]!.replace(",", "."));
  return /\bper\s+day\b|\/\s*day\b/i.test(text) ? 0 : null;
}

export type PerDayDecision = { convert: { rate: number; days: number } } | { flag: string } | null;

/**
 * Whether an estimate whose note says "per day" can become a per-day estimate. Only when its amount equals
 * rate × days of the stay; otherwise it is flagged for me to look at, and nothing changes.
 */
export function perDayDecision(e: { amount: number | string; title?: string | null; notes?: string | null; per_day_rate?: number | string | null; kind: string }, stayDays: number | null): PerDayDecision {
  if (e.kind !== "planned" || e.per_day_rate != null) return null;
  const rate = perDayRateIn(e.title) ?? perDayRateIn(e.notes);
  if (rate === null) return null;
  const amount = num(e.amount);
  if (!stayDays) return { flag: "Says per day, but its city has no dates." };
  if (rate > 0 && Math.abs(rate * stayDays - amount) < 0.01) return { convert: { rate, days: stayDays } };
  if (rate === 0 && amount > 0) {
    const r = round2(amount / stayDays);
    if (Math.abs(r * stayDays - amount) < 0.01) return { convert: { rate: r, days: stayDays } };
  }
  return { flag: `Says ${rate ? `${rate}/day` : "per day"}, but ${amount} isn't that × ${stayDays} days.` };
}

// ---------------------------------------------------------------------------
// Mark as paid
// ---------------------------------------------------------------------------

export type PaymentPlan = { full: boolean; paidBase: number; remainingBase: number; variance: number | null };

/** Paying an estimate in full turns it into the spent row; less than that (a deposit) leaves the rest planned. */
export function planPayment(estimateBase: number, paidBase: number, partial: boolean): PaymentPlan {
  const remainingBase = round2(estimateBase - paidBase);
  const full = !partial || remainingBase <= 0;
  return { full, paidBase: round2(paidBase), remainingBase: full ? 0 : remainingBase, variance: full ? round2(paidBase - estimateBase) : null };
}

/** Actual minus estimate for a paid row that came from an estimate, else null. */
export function varianceOf(e: Pick<BudgetRow, "kind" | "amount_base" | "estimate_amount_base">): number | null {
  if (e.kind !== "actual" || e.estimate_amount_base == null || e.estimate_amount_base === "") return null;
  return round2(num(e.amount_base) - num(e.estimate_amount_base));
}

export function totalVariance(rows: BudgetRow[]) {
  const v = rows.filter((e) => !isCancelled(e)).map(varianceOf).filter((x): x is number => x !== null);
  return { count: v.length, total: round2(v.reduce((s, x) => s + x, 0)) };
}

// ---------------------------------------------------------------------------
// Cash
// ---------------------------------------------------------------------------

/** Categories that are usually paid in cash where cards don't work. */
export const USUALLY_CASH: ExpenseCategory[] = ["food", "transport", "activities", "shopping", "other"];

export type CashNeed = { currency: string; amount: number; base: number };

/**
 * Cash the planned costs need, by currency: estimates to be paid in cash, and in countries where my cards
 * don't work, the usually-cash categories too (in that country's currency).
 */
export function cashNeeds(rows: BudgetRow[], ctx: { noCardCountries: Map<string, string>; rates: FxRates | null; baseCurrency: string }): CashNeed[] {
  const by = new Map<string, { amount: number; base: number }>();
  for (const e of rows) {
    if (!isPlanned(e)) continue;
    const local = e.trip_country_id ? ctx.noCardCountries.get(e.trip_country_id) : undefined;
    // Where my cards don't work, "card" is only the default, not a plan.
    const inCash = e.payment_method === "cash" || (local && USUALLY_CASH.includes(e.category as ExpenseCategory));
    if (!inCash) continue;
    const base = num(e.amount_base);
    // In the expense's own currency when it isn't the base one, else in the country's.
    const currency = e.currency && e.currency !== ctx.baseCurrency ? e.currency : (local ?? e.currency ?? ctx.baseCurrency);
    const rate = currency === ctx.baseCurrency ? 1 : rateToBase(ctx.rates, currency);
    const amount = currency === e.currency ? num(e.amount) : rate ? base / rate : base;
    const t = by.get(currency) ?? { amount: 0, base: 0 };
    by.set(currency, { amount: t.amount + amount, base: t.base + base });
  }
  return [...by].map(([currency, t]) => ({ currency, amount: round2(t.amount), base: round2(t.base) })).sort((a, b) => b.base - a.base);
}

export type CashPlanRow = CashNeed & { have: number; short: number; shortBase: number };

export type CashPlan = {
  rows: CashPlanRow[];
  needBase: number;
  shortBase: number;
  /** What to bring to exchange for the shortfall, rate margin included, in each currency offered. */
  bring: { currency: string; amount: number }[];
};

/** Compares the cash needed with the wallets and suggests USD or EUR to bring, with a margin for the exchange. */
export function cashPlan(needs: CashNeed[], balances: Record<string, number>, ctx: { rates: FxRates | null; baseCurrency: string; marginPct: number; bringIn?: string[] }): CashPlan {
  const rows = needs.map((n) => {
    const have = round2(Math.max(0, balances[n.currency] ?? 0));
    const short = round2(Math.max(0, n.amount - have));
    const shortBase = n.amount > 0 ? round2((short / n.amount) * n.base) : 0;
    return { ...n, have, short, shortBase };
  });
  const shortBase = round2(rows.reduce((s, r) => s + r.shortBase, 0));
  const factor = 1 + Math.max(0, ctx.marginPct) / 100;
  const bring = shortBase > 0
    ? (ctx.bringIn ?? ["USD", "EUR"]).flatMap((c) => {
        const r = c === ctx.baseCurrency ? 1 : rateToBase(ctx.rates, c);
        return r ? [{ currency: c, amount: Math.ceil((shortBase * factor) / r / 10) * 10 }] : [];
      })
    : [];
  return { rows, needBase: round2(rows.reduce((s, r) => s + r.base, 0)), shortBase, bring };
}

export type ExchangeFee = {
  /** Effective rate: units given per unit received. */
  effective: number;
  /** Market rate: units given per unit received. */
  market: number;
  /** What the exchange cost above the market rate, in the given currency (0 when it was better). */
  feeGiven: number;
  feeBase: number | null;
  pct: number;
};

/** The hidden cost of an exchange: what was given minus what the received money is worth at the market rate. */
export function exchangeFee(i: { given: number; received: number; market: number; givenRateToBase: number | null }): ExchangeFee | null {
  if (!(i.given > 0) || !(i.received > 0) || !(i.market > 0)) return null;
  const fair = i.received * i.market;
  const fee = Math.max(0, i.given - fair);
  return {
    effective: Math.round((i.given / i.received) * 1e8) / 1e8,
    market: i.market,
    feeGiven: round2(fee),
    feeBase: i.givenRateToBase ? round2(fee * i.givenRateToBase) : null,
    pct: Math.round(((i.given - fair) / i.given) * 1000) / 10,
  };
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------

/** Spending today that no estimate covered: what the daily allowance is for. */
const unplannedOn = (rows: BudgetRow[], date: string) => sumOf(rows.filter((e) => isSpent(e) && e.date === date && e.estimate_amount_base == null && !e.estimate_id));

export type TodayAllowance = { allowance: number; spentToday: number; left: number; carryOver: number; daysLeft: number };

/**
 * Today's allowance: what is free in the budget once spending before today and every remaining estimate
 * are taken off, over the days left including today. The carry-over is what yesterday's allowance had
 * left (or went over), already spread across the remaining days.
 */
export function todayAllowance(rows: BudgetRow[], totalBudget: number, span: TripSpan, today: string): TodayAllowance | null {
  if (span.phase !== "during" || totalBudget <= 0) return null;
  const spent = sumOf(rows.filter(isSpent));
  const planned = sumOf(rows.filter(isPlanned));
  const spentToday = unplannedOn(rows, today);
  const free = totalBudget - (spent - spentToday) - planned;
  const allowance = round2(free / span.daysLeft);
  let carryOver = 0;
  const yesterday = addDay(today, -1);
  if (span.start && yesterday >= span.start) {
    const spentYesterday = unplannedOn(rows, yesterday);
    const allowanceYesterday = (free + spentYesterday) / (span.daysLeft + 1);
    carryOver = round2(allowanceYesterday - spentYesterday);
  }
  return { allowance, spentToday, left: round2(allowance - spentToday), carryOver, daysLeft: span.daysLeft };
}

// ---------------------------------------------------------------------------
// Recent combos for the expense form
// ---------------------------------------------------------------------------

export type Combo = { category: ExpenseCategory; cityId: string | null; countryId: string | null; walletId: string | null; payment: string; currency: string | null };

/** Up to `n` category + city (+ wallet) combinations, most frequent in the last 20 expenses first. */
export function recentCombos(rows: BudgetRow[], n = 3): Combo[] {
  const recent = [...rows].sort((a, b) => (b.created_at ?? b.date).localeCompare(a.created_at ?? a.date)).slice(0, 20);
  const seen = new Map<string, { combo: Combo; count: number; order: number }>();
  recent.forEach((e, i) => {
    const combo: Combo = { category: e.category as ExpenseCategory, cityId: e.city_id ?? null, countryId: e.trip_country_id ?? null, walletId: e.payment_method === "cash" ? (e.wallet_id ?? null) : null, payment: e.payment_method ?? "card", currency: e.currency ?? null };
    const key = `${combo.category}|${combo.cityId}|${combo.walletId}|${combo.payment}`;
    const s = seen.get(key);
    if (s) s.count++;
    else seen.set(key, { combo, count: 1, order: i });
  });
  return [...seen.values()].sort((a, b) => b.count - a.count || a.order - b.order).slice(0, n).map((s) => s.combo);
}

// ---------------------------------------------------------------------------
// The summary every page reads
// ---------------------------------------------------------------------------

export type BudgetSummary = Headline & {
  /** Same as leftToSpend; kept for older readers. */
  remaining: number;
  /** Budget minus planned; kept for older readers. */
  afterEstimates: number;
  avgPerDay: number;
  remainingPerDay: number | null;
  span: TripSpan;
  daysElapsed: number;
  daysRemaining: number;
  byCategory: CategoryTotals[];
  /** Countries only, in route order: the old shape the dashboard and the assistant read. */
  byCountry: CountryBudget[];
  scopes: ScopeTotals[];
  caps: CapSummary;
  timeline: TimelinePoint[];
  cumulative: { date: string; spent: number }[];
  variance: { count: number; total: number };
};

export type SummaryOptions = { ctx?: ScopeContext; today?: string; transitCap?: number };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Every number on the Budget page, from the expenses, the trips in view and their countries. */
export function summarizeBudget(expenses: BudgetRow[], trips: Pick<Trip, "total_budget" | "start_date" | "end_date">[], countries: (CountryRef & { arrive_date?: string | null; depart_date?: string | null })[], opts: SummaryOptions = {}): BudgetSummary {
  const today = opts.today ?? todayUtc();
  const tripBudgets = trips.reduce((s, t) => s + num(t.total_budget), 0);
  const countryCaps = countries.reduce((s, c) => s + num(c.budget), 0);
  const totalBudget = round2(tripBudgets || countryCaps);
  const transitCap = opts.transitCap ?? trips.reduce((s, t) => s + num((t as { transit_cap?: number | null }).transit_cap), 0);

  const starts = [...trips.map((t) => t.start_date), ...countries.map((c) => c.arrive_date)].filter(Boolean) as string[];
  const ends = [...trips.map((t) => t.end_date), ...countries.map((c) => c.depart_date)].filter(Boolean) as string[];
  const ownStarts = trips.map((t) => t.start_date).filter(Boolean) as string[];
  const ownEnds = trips.map((t) => t.end_date).filter(Boolean) as string[];
  const start = (ownStarts.length ? ownStarts : starts).sort()[0] ?? null;
  const end = (ownEnds.length ? ownEnds : ends).sort().at(-1) ?? null;
  const span = tripSpan(start, end, today);

  const h = headline(expenses, totalBudget, span);
  const scopes = scopeTotals(expenses, countries, opts.ctx, transitCap);
  const points = timeline(expenses, span, totalBudget);

  return {
    ...h,
    remaining: h.leftToSpend,
    afterEstimates: round2(totalBudget - h.planned),
    avgPerDay: h.avgSpentPerDay ?? 0,
    remainingPerDay: h.perDayRemaining,
    span,
    daysElapsed: span.daysElapsed,
    daysRemaining: span.daysLeft,
    byCategory: categoryTotals(expenses),
    byCountry: scopes.filter((s) => s.kind === "country").map((s) => ({ id: s.key, name: s.name, flag: s.flag, actual: s.spent, planned: s.planned, cap: s.cap })),
    scopes,
    caps: capSummary(scopes, totalBudget),
    timeline: points,
    cumulative: points.filter((p) => p.daySpent > 0).map((p) => ({ date: p.date, spent: p.cumSpent })),
    variance: totalVariance(expenses),
  };
}

/** The places a trip's titles can name: its cities with their country, and home. */
export function placesOf(cities: { name: string; trip_country_id: string }[], countries: { id: string; name: string }[], home: string | null | undefined): PlaceRef[] {
  return [
    ...cities.map((c) => ({ name: c.name, countryId: c.trip_country_id })),
    ...countries.map((c) => ({ name: c.name, countryId: c.id })),
    ...(home ? [{ name: home.split(",")[0]!.trim(), countryId: null, home: true }] : []),
  ];
}
