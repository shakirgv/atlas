import { tr } from "@/lib/i18n";
/**
 * The data side of the budget migration, worked out from the rows alone so it can be shown before it is
 * applied: which expenses get a scope ("Getting there & back", "Trip-wide"), which booking each existing
 * expense belongs to, and which "~55/day" estimates become per-day ones. Pure: server, browser and tests.
 */
import { perDayDecision, scopeToSave, type BudgetRow, type ScopeContext } from "@/lib/budget";
import { bookingBaseCost } from "@/lib/leg-costs";
import type { FxRates } from "@/lib/money";
import { stayDays } from "@/lib/stay";
import type { BookingType, ExpenseCategory } from "@/lib/types";

/** The budget category a booking's cost belongs to. */
export const BOOKING_TO_EXPENSE: Record<BookingType, ExpenseCategory> = {
  flight: "flights",
  train: "transport",
  bus: "transport",
  ferry: "transport",
  car: "transport",
  hotel: "accommodation",
  hostel: "accommodation",
  apartment: "accommodation",
  tour: "activities",
  other: "other",
};

type TidyExpense = BudgetRow & { trip_id: string; amount: number | string; notes?: string | null };
type TidyBooking = { id: string; trip_id: string; type: string; title: string; start_at: string | null; cost: number | null; currency: string | null; status?: string; from_label?: string | null; to_label?: string | null; from_city?: string | null };
type TidyCity = { id: string; arrive_date: string | null; depart_date: string | null };

export type TidyPlan = {
  scopes: { id: string; scope: "transit" | "trip" | "country" }[];
  links: { expenseId: string; bookingId: string }[];
  perDay: { id: string; rate: number; days: number }[];
  flags: { id: string; note: string }[];
};

const dayGap = (a: string, b: string) => Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86_400_000;
const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
const sharesWord = (a: string | null | undefined, b: string | null | undefined) => {
  if (!a || !b) return false;
  const wa = words(a);
  return [...words(b)].some((w) => wa.has(w));
};

/**
 * Pairs an existing expense with a booking it duplicates: same trip and category, an amount within 5%
 * (or 5 in the base currency) and a date within three days, or a shared word in the title. Each booking
 * and each expense is used once; the closest amount wins.
 */
export function bookingLinks(expenses: TidyExpense[], bookings: TidyBooking[], baseCurrency: string, rates: FxRates | null): TidyPlan["links"] {
  const taken = new Set(expenses.flatMap((e) => (e.booking_id ? [e.booking_id] : [])));
  const used = new Set<string>();
  const out: TidyPlan["links"] = [];
  for (const b of bookings) {
    if (taken.has(b.id) || b.status === "cancelled") continue;
    const cost = bookingBaseCost(b, baseCurrency, rates);
    if (cost == null || cost <= 0) continue;
    const category = BOOKING_TO_EXPENSE[b.type as BookingType] ?? "other";
    const date = b.start_at?.slice(0, 10) ?? null;
    const candidates = expenses
      .filter((e) => !e.booking_id && !used.has(e.id) && e.trip_id === b.trip_id && e.category === category && !e.cancelled_at)
      .filter((e) => {
        const amount = Number(e.amount_base);
        const close = Math.abs(amount - cost) <= Math.max(5, cost * 0.05);
        const near = date ? dayGap(e.date, date) <= 3 : false;
        return close && (near || sharesWord(e.title, b.title));
      })
      .sort((x, y) => Math.abs(Number(x.amount_base) - cost) - Math.abs(Number(y.amount_base) - cost));
    const best = candidates[0];
    if (best) {
      used.add(best.id);
      out.push({ expenseId: best.id, bookingId: b.id });
    }
  }
  return out;
}

/** Everything the migration would change for these expenses. Rows that already have a scope are left alone. */
export function tidyPlan(expenses: TidyExpense[], bookings: TidyBooking[], cities: TidyCity[], ctx: ScopeContext, baseCurrency: string, rates: FxRates | null): TidyPlan {
  const links = bookingLinks(expenses, bookings, baseCurrency, rates);
  const linkOf = new Map(links.map((l) => [l.expenseId, l.bookingId]));
  const scopes: TidyPlan["scopes"] = [];
  const perDay: TidyPlan["perDay"] = [];
  const flags: TidyPlan["flags"] = [];
  const cityById = new Map(cities.map((c) => [c.id, c]));
  for (const e of expenses) {
    const scope = scopeToSave({ ...e, booking_id: e.booking_id ?? linkOf.get(e.id) ?? null }, ctx);
    // Only a change worth saving: a cost that moves out of its country, or one with no country.
    if (scope && scope !== "country") scopes.push({ id: e.id, scope });
    const city = e.city_id ? cityById.get(e.city_id) : null;
    const decision = perDayDecision(e, city ? stayDays(city.arrive_date, city.depart_date) : null);
    if (decision && "convert" in decision) perDay.push({ id: e.id, ...decision.convert });
    else if (decision && "flag" in decision && !(e as { review_note?: string | null }).review_note) flags.push({ id: e.id, note: decision.flag });
  }
  return { scopes, links, perDay, flags };
}

export const tidyCount = (p: TidyPlan) => new Set([...p.scopes.map((s) => s.id), ...p.links.map((l) => l.expenseId), ...p.perDay.map((d) => d.id), ...p.flags.map((f) => f.id)]).size;

/** One change of the tidy-up, as sent back to apply it. */
export type TidyChange =
  | { type: "scope"; id: string; scope: "transit" | "trip" }
  | { type: "link"; id: string; bookingId: string }
  | { type: "perDay"; id: string; rate: number; days: number }
  | { type: "flag"; id: string; note: string };

/** A change as the review dialog shows it: the expense, what it is now and what it becomes. */
export type TidyItem = { key: string; change: TidyChange; title: string; date: string; amountBase: number; from: string; to: string };

const SCOPE_LABEL = {
  get transit() { return tr("budget.scopes.transit"); },
  get trip() { return tr("budget.scopes.trip"); },
};

/** Every change of a plan, with the words to show it. */
export function tidyItems(
  plan: TidyPlan,
  expenses: (TidyExpense & { title?: string | null })[],
  names: { countries: { id: string; name: string; flag?: string }[]; cities: { id: string; name: string }[]; bookings: { id: string; title: string }[] },
  money: (n: number) => string,
): TidyItem[] {
  const byId = new Map(expenses.map((e) => [e.id, e]));
  const where = (e: TidyExpense) => {
    const country = names.countries.find((c) => c.id === e.trip_country_id);
    const city = names.cities.find((c) => c.id === e.city_id);
    return country ? [`${country.flag ? `${country.flag} ` : ""}${country.name}`, city?.name].filter(Boolean).join(" · ") : tr("budget.tidy.noCountry");
  };
  const out: TidyItem[] = [];
  const push = (change: TidyChange, from: string, to: string) => {
    const e = byId.get(change.id);
    if (!e) return;
    out.push({ key: `${change.type}:${change.id}`, change, title: e.title?.split("\n")[0] || String(e.category), date: e.date, amountBase: Number(e.amount_base), from, to });
  };
  for (const s of plan.scopes) if (s.scope !== "country") push({ type: "scope", id: s.id, scope: s.scope }, where(byId.get(s.id)!), SCOPE_LABEL[s.scope]);
  for (const l of plan.links) push({ type: "link", id: l.expenseId, bookingId: l.bookingId }, tr("budget.tidy.notLinked"), tr("budget.tidy.bookingNamed", { title: names.bookings.find((b) => b.id === l.bookingId)?.title ?? "—" }));
  for (const d of plan.perDay) push({ type: "perDay", id: d.id, rate: d.rate, days: d.days }, tr("budget.tidy.totalAmount", { amount: money(Number(byId.get(d.id)?.amount_base ?? 0)) }), tr("budget.tidy.perDayLine", { rate: money(d.rate), days: d.days }));
  for (const f of plan.flags) push({ type: "flag", id: f.id, note: f.note }, tr("budget.tidy.noNote"), tr("budget.tidy.flagNote", { note: f.note }));
  return out;
}
