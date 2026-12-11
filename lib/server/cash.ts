import "server-only";
import { tr } from "@/lib/i18n";
import { getRates } from "@/lib/fx";
import { planSpend, summarizeCash, tripCurrencyFit, type TripCurrencies } from "@/lib/cash";
import { primaryCurrency } from "@/lib/countries";
import { mergeCountryInfo } from "@/lib/country-info";
import { CURRENCIES, rateToBase, round2 } from "@/lib/money";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { CashTransaction, CashWallet } from "@/lib/types";

const MISSING = ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"];
const isMissing = (e: { code?: string } | null | undefined) => MISSING.includes(e?.code ?? "");

type CountryLike = { id: string; country_code: string };

/** ISO codes named in a free-text note such as "USD or EUR, exchanged at banks". */
export function currenciesIn(text: string | null | undefined): string[] {
  if (!text) return [];
  const known = new Set<string>(CURRENCIES);
  return [...new Set(text.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? [])].filter((c) => known.has(c));
}

/**
 * What the trip's countries say about money: their own currencies, the cash to bring (from the Essentials
 * "Payments" card, my edits included), and the countries where my cards don't work, with their currency.
 */
export async function tripCurrencies(supabase: ServerSupabase, countries: CountryLike[]): Promise<TripCurrencies> {
  const codes = [...new Set(countries.map((c) => c.country_code.trim()))];
  const { data: overrides } = codes.length ? await supabase.from("country_info_overrides").select("*").in("country_code", codes) : { data: [] };
  const local: string[] = [];
  const bring: string[] = [];
  const noCard: Record<string, string> = {};
  for (const c of countries) {
    const code = c.country_code.trim();
    const info = mergeCountryInfo(code, overrides?.find((o) => o.country_code === code) ?? null);
    const currency = primaryCurrency(code);
    if (currency && !local.includes(currency)) local.push(currency);
    for (const x of currenciesIn(info.payments_cash_currency.value)) if (!bring.includes(x) && !local.includes(x)) bring.push(x);
    if (currency && info.payments_cards.value?.trim().toLowerCase() === "no") noCard[c.id] = currency;
  }
  return { local, bring, noCard };
}

/** The trip's countries where cards don't work, with their currency. */
export function noCardCountries(currencies: TripCurrencies) {
  return new Map(Object.entries(currencies.noCard));
}

/**
 * Wallets, transactions and totals for one trip (all of them with no trip). Archived wallets are left
 * out. Before 024_budget.sql runs, wallets belong to no trip and every one is shown.
 */
export async function loadCash(supabase: ServerSupabase, baseCurrency: string, opts: { tripId?: string | null; currencies?: TripCurrencies } = {}) {
  let walletRes = opts.tripId
    ? await supabase.from("cash_wallets").select("*").or(`trip_id.eq.${opts.tripId},trip_id.is.null`).is("archived_at", null).order("created_at")
    : await supabase.from("cash_wallets").select("*").order("created_at");
  if (walletRes.error && isMissing(walletRes.error)) walletRes = await supabase.from("cash_wallets").select("*").order("created_at");
  const list = ((walletRes.data ?? []) as CashWallet[]).filter((w) => !(w as { archived_at?: string | null }).archived_at);
  const ids = list.map((w) => w.id);
  const { data: txs } = ids.length ? await supabase.from("cash_transactions").select("*").in("wallet_id", ids) : { data: [] };
  const transactions = (txs ?? []) as CashTransaction[];
  const feeIds = transactions.flatMap((t) => (t.fee_expense_id ? [t.fee_expense_id] : []));
  const [fees, rates] = await Promise.all([
    feeIds.length ? supabase.from("expenses").select("amount_base").in("id", feeIds) : Promise.resolve({ data: [] as { amount_base: number }[] }),
    getRates(baseCurrency),
  ]);
  const feesPaid = (fees.data ?? []).reduce((sum, e) => sum + Number(e.amount_base), 0);
  const summary = summarizeCash(list, transactions, { rates, baseCurrency, feesPaid });
  return { ...summary, fit: tripCurrencyFit(summary.wallets, opts.currencies ?? null), tripId: opts.tripId ?? null };
}

/** Mid-market price of one `unit` in `pay`, or null when no rate is available. */
export async function midMarket(unit: string, pay: string) {
  if (unit === pay) return 1;
  return rateToBase(await getRates(pay), unit);
}

/** Inserts a fee as a normal expense, converted to the base currency like any other. */
export async function insertFeeExpense(
  supabase: ServerSupabase,
  plan: { title: string; category: "fees"; kind: "actual"; payment_method: string; amount: number; currency: string; date: string; trip_id: string; trip_country_id: string | null; notes?: string | null } | null,
) {
  if (!plan) return null;
  const { data: settings } = await supabase.from("settings").select("base_currency").maybeSingle();
  const base = settings?.base_currency ?? "USD";
  const rate = plan.currency === base ? 1 : rateToBase(await getRates(base), plan.currency);
  if (!rate) throw new Error(tr("errors.noRateForFee", { currency: plan.currency, base }));
  const { data, error } = await supabase
    .from("expenses")
    .insert({ ...plan, fx_rate: rate, amount_base: round2(plan.amount * rate) })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** The trip's wallet for a currency, created on first use. Before 024 runs there is one per currency. */
export async function walletForCurrency(supabase: ServerSupabase, userId: string, currency: string, tripId?: string | null) {
  if (tripId) {
    const own = await supabase.from("cash_wallets").select("id").eq("currency", currency).eq("trip_id", tripId).maybeSingle();
    if (!own.error) {
      if (own.data) return own.data.id;
      const made = await supabase.from("cash_wallets").insert({ user_id: userId, currency, trip_id: tripId }).select("id").single();
      if (made.error) throw new Error(made.error.message);
      return made.data.id;
    }
    if (!isMissing(own.error)) throw new Error(own.error.message);
  }
  const { data: existing } = await supabase.from("cash_wallets").select("id").eq("currency", currency).limit(1).maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await supabase.from("cash_wallets").insert({ user_id: userId, currency }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

/**
 * Keeps an expense and its spend transaction in step: creates, updates, moves or removes the
 * transaction so the wallet always matches what the expense says. Call after saving an expense.
 */
export async function syncExpenseSpend(supabase: ServerSupabase, expense: { id: string; payment_method: string; wallet_id: string | null; kind: string; amount: number; date: string; title: string | null }) {
  const plan = planSpend(expense);
  const { data: existing } = await supabase.from("cash_transactions").select("id").eq("expense_id", expense.id).eq("type", "spend").maybeSingle();
  const { error } = plan
    ? existing
      ? await supabase.from("cash_transactions").update(plan).eq("id", existing.id)
      : await supabase.from("cash_transactions").insert(plan)
    : existing
      ? await supabase.from("cash_transactions").delete().eq("id", existing.id)
      : { error: null };
  if (error) throw new Error(error.message);
}
