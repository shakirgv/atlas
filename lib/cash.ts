import { tr } from "@/lib/i18n";
import { rateToBase, round2, type FxRates } from "@/lib/money";
import type { CashTransaction, CashTxType, CashWallet } from "@/lib/types";

/** Rate precision kept in the database: numeric(18, 8). */
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;

export const CASH_TX_META: Record<CashTxType, { label: string }> = {
  withdrawal: { get label() { return tr("cash.txType.withdrawal"); } },
  exchange_in: { get label() { return tr("cash.txType.exchangeIn"); } },
  exchange_out: { get label() { return tr("cash.txType.exchangeOut"); } },
  spend: { get label() { return tr("cash.txType.spend"); } },
  received: { get label() { return tr("cash.txType.received"); } },
  adjustment: { get label() { return tr("cash.txType.adjustment"); } },
};

/** Balance = sum of signed transaction amounts, in the wallet's currency. */
export function walletBalance(txs: { amount: number | string }[]) {
  return round2(txs.reduce((sum, t) => sum + Number(t.amount), 0));
}

/** Units of the paying currency per one unit received. */
export function effectiveRate(paid: number, received: number) {
  return received > 0 && paid > 0 ? round8(paid / received) : null;
}

/** Percent paid above the mid-market rate (negative means better than mid-market). */
export function costOverMid(effective: number | null | undefined, mid: number | null | undefined) {
  return effective && mid ? Math.round((effective / mid - 1) * 1000) / 10 : null;
}

/** Everything the cash cost me in the paying currency. A fee in the received currency converts at mid-market. */
export function totalPaid(i: { paid: number; paidCurrency: string; receivedCurrency: string; fee?: number | null; feeCurrency?: string | null; mid?: number | null }) {
  const fee = i.fee ?? 0;
  if (!fee) return i.paid;
  if (i.feeCurrency === i.paidCurrency) return round2(i.paid + fee);
  if (i.feeCurrency === i.receivedCurrency && i.mid) return round2(i.paid + fee * i.mid);
  return i.paid;
}

/** "You paid 2.8% over the mid-market rate." */
export function costSentence(pct: number | null) {
  if (pct === null) return null;
  if (Math.abs(pct) < 0.05) return tr("cash.rate.same");
  return pct > 0 ? tr("cash.rate.over", { percent: pct }) : tr("cash.rate.under", { percent: Math.abs(pct) });
}

type FeeInput = { fee?: number | null; feeCurrency?: string | null; date: string; tripId?: string | null; tripCountryId?: string | null; title: string };
export type FeeExpensePlan = { title: string; category: "fees"; kind: "actual"; payment_method: "card"; amount: number; currency: string; date: string; trip_id: string; trip_country_id: string | null };

function planFee(i: FeeInput): FeeExpensePlan | null {
  if (!i.fee || i.fee <= 0) return null;
  if (!i.feeCurrency) throw new Error(tr("cash.pickFeeCurrency"));
  if (!i.tripId) throw new Error(tr("cash.pickFeeTrip"));
  return { title: i.title, category: "fees", kind: "actual", payment_method: "card", amount: round2(i.fee), currency: i.feeCurrency, date: i.date, trip_id: i.tripId, trip_country_id: i.tripCountryId ?? null };
}

export type WithdrawalInput = {
  walletId: string;
  walletCurrency: string;
  date: string;
  received: number;
  charged: number;
  chargedCurrency: string;
  fee?: number | null;
  feeCurrency?: string | null;
  note?: string | null;
  tripId?: string | null;
  tripCountryId?: string | null;
};

/**
 * Getting cash is not an expense: only a fee becomes one (spending the cash is the expense).
 * `mid` is the mid-market price of one wallet unit in the card currency.
 */
export function planWithdrawal(i: WithdrawalInput, mid: number | null) {
  const paid = totalPaid({ paid: i.charged, paidCurrency: i.chargedCurrency, receivedCurrency: i.walletCurrency, fee: i.fee, feeCurrency: i.feeCurrency, mid });
  return {
    tx: {
      wallet_id: i.walletId,
      type: "withdrawal" as const,
      date: i.date,
      amount: round2(i.received),
      counter_amount: round2(i.charged),
      counter_currency: i.chargedCurrency,
      fee_amount: i.fee ? round2(i.fee) : null,
      fee_currency: i.fee ? (i.feeCurrency ?? null) : null,
      effective_rate: effectiveRate(paid, i.received),
      mid_market_rate: mid ? round8(mid) : null,
      note: i.note ?? null,
    },
    feeExpense: planFee({ ...i, title: tr("cash.atmFee") }),
  };
}

export type ExchangeInput = {
  fromWalletId: string;
  fromCurrency: string;
  fromAmount: number;
  toWalletId: string;
  toCurrency: string;
  toAmount: number;
  date: string;
  fee?: number | null;
  feeCurrency?: string | null;
  note?: string | null;
  tripId?: string | null;
  tripCountryId?: string | null;
};

/** A linked pair (money moves between wallets, no expense). `mid` prices one "to" unit in the "from" currency. */
export function planExchange(i: ExchangeInput, mid: number | null) {
  if (i.fromWalletId === i.toWalletId) throw new Error(tr("cash.pickTwoWallets"));
  const paid = totalPaid({ paid: i.fromAmount, paidCurrency: i.fromCurrency, receivedCurrency: i.toCurrency, fee: i.fee, feeCurrency: i.feeCurrency, mid });
  const shared = { date: i.date, effective_rate: effectiveRate(paid, i.toAmount), mid_market_rate: mid ? round8(mid) : null, note: i.note ?? null };
  return {
    out: {
      ...shared,
      wallet_id: i.fromWalletId,
      type: "exchange_out" as const,
      amount: -round2(i.fromAmount),
      counter_amount: round2(i.toAmount),
      counter_currency: i.toCurrency,
      fee_amount: i.fee ? round2(i.fee) : null,
      fee_currency: i.fee ? (i.feeCurrency ?? null) : null,
    },
    in: { ...shared, wallet_id: i.toWalletId, type: "exchange_in" as const, amount: round2(i.toAmount), counter_amount: round2(i.fromAmount), counter_currency: i.fromCurrency },
    feeExpense: planFee({ ...i, title: tr("cash.exchangeFee") }),
  };
}

type ExpenseLike = { id: string; payment_method?: string | null; wallet_id?: string | null; kind: string; amount: number | string; date: string; title?: string | null };

/**
 * The spend transaction an expense should have: spending cash takes it out of the wallet, once.
 * A planned expense hasn't happened yet and a card payment never touches cash, so both give null.
 */
export function planSpend(e: ExpenseLike) {
  if (e.payment_method !== "cash" || !e.wallet_id || e.kind !== "actual") return null;
  return { wallet_id: e.wallet_id, type: "spend" as const, date: e.date, amount: -round2(Number(e.amount)), expense_id: e.id, note: e.title ?? null };
}

export type WalletView = CashWallet & { balance: number; lastActivity: string | null; low: boolean; baseValue: number | null; transactions: CashTransaction[] };

export type CashSummary = {
  wallets: WalletView[];
  /** Sum of every convertible wallet, in the base currency. */
  cashOnHand: number;
  /** Currencies left out of `cashOnHand` because no rate was available. */
  unconverted: string[];
  feesPaid: number;
};

export function summarizeCash(wallets: CashWallet[], txs: CashTransaction[], ctx: { rates: FxRates | null; baseCurrency: string; feesPaid: number }): CashSummary {
  const views = wallets.map((w) => {
    const transactions = txs.filter((t) => t.wallet_id === w.id).sort((a, b) => b.date.localeCompare(a.date, "en") || b.created_at.localeCompare(a.created_at, "en"));
    const balance = walletBalance(transactions);
    const rate = w.currency === ctx.baseCurrency ? 1 : rateToBase(ctx.rates, w.currency);
    return {
      ...w,
      transactions,
      balance,
      lastActivity: transactions[0]?.date ?? null,
      low: w.low_balance_alert != null && balance < Number(w.low_balance_alert),
      baseValue: rate ? round2(balance * rate) : null,
    };
  });
  return {
    wallets: views,
    cashOnHand: round2(views.reduce((sum, w) => sum + (w.baseValue ?? 0), 0)),
    unconverted: views.filter((w) => w.baseValue === null && w.balance !== 0).map((w) => w.currency),
    feesPaid: round2(ctx.feesPaid),
  };
}

/** What a trip's countries say about money: their currencies, cash to bring, and where cards don't work (country id → currency). */
export type TripCurrencies = { local: string[]; bring: string[]; noCard: Record<string, string> };

export type WalletFit = {
  /** Wallets that fit the trip, or hold money. */
  main: WalletView[];
  /** Empty wallets in a currency the trip doesn't use. */
  other: WalletView[];
  /** Currencies the trip uses that have no wallet yet. */
  missing: string[];
  /** The trip's own currencies: created empty when the Cash tab first opens. */
  local: string[];
};

/** Splits wallets into the ones that fit the trip and empty ones that don't, and names what is missing. */
export function tripCurrencyFit(wallets: WalletView[], currencies: TripCurrencies | null): WalletFit {
  if (!currencies) return { main: wallets, other: [], missing: [], local: [] };
  const fits = new Set([...currencies.local, ...currencies.bring]);
  const main = wallets.filter((w) => fits.has(w.currency) || w.balance !== 0);
  const other = wallets.filter((w) => !fits.has(w.currency) && w.balance === 0);
  const have = new Set(wallets.map((w) => w.currency));
  return { main, other, missing: [...currencies.local, ...currencies.bring].filter((c) => !have.has(c)), local: currencies.local };
}

export type CashData = CashSummary & { fit: WalletFit; tripId: string | null };

export type HistoryRow = { tx: CashTransaction; balanceAfter: number };

/**
 * Oldest first, with the balance after each transaction. The balance is always worked out again from
 * the transactions, never stored, so editing or deleting one keeps every later balance right.
 */
export function walletHistory(txs: CashTransaction[]): HistoryRow[] {
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date, "en") || a.created_at.localeCompare(b.created_at, "en"));
  let running = 0;
  return sorted.map((tx) => {
    running = round2(running + Number(tx.amount));
    return { tx, balanceAfter: running };
  });
}

/** One point per day with activity: the balance at the end of it. */
export function balanceSeries(txs: CashTransaction[]): { date: string; balance: number }[] {
  const out: { date: string; balance: number }[] = [];
  for (const { tx, balanceAfter } of walletHistory(txs)) {
    const last = out.at(-1);
    if (last?.date === tx.date) last.balance = balanceAfter;
    else out.push({ date: tx.date, balance: balanceAfter });
  }
  return out;
}

/** The "Card" pseudo-wallet: paid expenses by card, newest first, and their total in the base currency. */
export function cardPayments<T extends { kind: string; payment_method?: string | null; amount_base: number | string; date: string; cancelled_at?: string | null }>(expenses: T[]) {
  const list = expenses.filter((e) => e.kind === "actual" && e.payment_method === "card" && !e.cancelled_at).sort((a, b) => b.date.localeCompare(a.date));
  return { list, total: round2(list.reduce((s, e) => s + Number(e.amount_base), 0)) };
}
