"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { fmtList } from "@/lib/format";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Archive, ArchiveRestore, ArrowDownUp, Banknote, ChevronDown, CircleAlert, CreditCard, Hand, Landmark, MoreHorizontal, Pencil, Plus, Receipt, Scale, ShoppingBag, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { archiveWallet, ensureTripWallets } from "@/actions/budget";
import { createWallet, deleteCashTransaction, deleteWallet, restoreCashTransactions, updateCashTransaction } from "@/actions/cash";
import { cashNeeds, cashPlan, type TripSpan } from "@/lib/budget";
import { balanceSeries, cardPayments, CASH_TX_META, costOverMid, costSentence, walletHistory, type CashData, type TripCurrencies, type WalletView } from "@/lib/cash";
import { fmtDate } from "@/lib/dates";
import { formatMoney, type FxRates } from "@/lib/money";
import type { CashTransaction, CashTxType, Expense } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { FilterChip } from "@/components/ui/misc";
import { EntryDialog, ExchangeDialog, WalletDialog, WithdrawDialog, type TripOpt } from "./cash-dialogs";

const signed = (n: number, currency: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatMoney(Math.abs(n), currency)}`;

const FILTERS: { value: string; label: string; types: CashTxType[] }[] = [
  { value: "withdrawal", get label() { return tr("cash.filters.withdrawals"); }, types: ["withdrawal"] },
  { value: "exchange", get label() { return tr("cash.filters.exchanges"); }, types: ["exchange_in", "exchange_out"] },
  { value: "spend", get label() { return tr("cash.filters.spending"); }, types: ["spend"] },
  { value: "received", get label() { return tr("cash.txType.received"); }, types: ["received"] },
  { value: "adjustment", get label() { return tr("cash.filters.adjustments"); }, types: ["adjustment"] },
];

const DELETE_NOTE: Record<CashTxType, string> = {
  get withdrawal() { return tr("cash.deleteFeeToo"); },
  get exchange_in() { return tr("cash.deleteOtherSide"); },
  get exchange_out() { return tr("cash.deleteOtherSide"); },
  get spend() { return tr("cash.deleteExpenseToo"); },
  get received() { return tr("cash.balanceChanges"); },
  get adjustment() { return tr("cash.balanceChanges"); },
};

/** A small line of the balance over time. */
function Sparkline({ points, className }: { points: { date: string; balance: number }[]; className?: string }) {
  const t = useTranslations();
  if (points.length < 2) return null;
  const w = 120;
  const h = 32;
  const values = points.map((p) => p.balance);
  const min = Math.min(0, ...values);
  const max = Math.max(...values, min + 1);
  const xy = points.map((p, i) => `${((i / (points.length - 1)) * w).toFixed(1)},${(h - ((p.balance - min) / (max - min)) * h).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={cn("overflow-visible", className)} role="img" aria-label={t("cash.cashTab.balanceFrom", { date: fmtDate(points[0]!.date), date2: fmtDate(points.at(-1)!.date) })}>
      {min < 0 && <line x1={0} x2={w} y1={h - ((0 - min) / (max - min)) * h} y2={h - ((0 - min) / (max - min)) * h} stroke="var(--border)" strokeDasharray="2 3" />}
      <polyline points={xy.join(" ")} fill="none" stroke="var(--visited)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function TxRow({ tx, currency, balanceAfter, counterpart, expense }: { tx: CashTransaction; currency: string; balanceAfter: number; counterpart: string | null; expense: Expense | null }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(String(Math.abs(Number(tx.amount))));
  const [date, setDate] = useState(tx.date);
  const [note, setNote] = useState(tx.note ?? "");
  const [pending, start] = useTransition();
  const type = tx.type as CashTxType;
  const effective = tx.effective_rate ? Number(tx.effective_rate) : null;
  const market = tx.mid_market_rate ? Number(tx.mid_market_rate) : null;
  const pct = costOverMid(effective, market);
  const pay = type === "withdrawal" ? tx.counter_currency : type === "exchange_in" ? tx.counter_currency : currency;
  const got = type === "exchange_out" ? tx.counter_currency : currency;
  const detail = [
    counterpart ? (type === "exchange_out" ? tr("cash.history.to", { wallet: counterpart }) : type === "exchange_in" ? tr("cash.history.from", { wallet: counterpart }) : null) : null,
    tx.counter_amount && tx.counter_currency ? tr("cash.cashTab.counter", { type: type === "withdrawal" || type === "exchange_in" ? type : "other", amount: formatMoney(Number(tx.counter_amount), tx.counter_currency) }) : null,
    tx.fee_amount && tx.fee_currency ? tr("cash.fee", { amount: formatMoney(Number(tx.fee_amount), tx.fee_currency) }) : null,
    expense ? tr("cash.history.for", { title: expense.title || tr("cash.history.anExpense") }) : null,
    tx.note,
  ].filter(Boolean);
  const rate = (n: number) => n.toFixed(n < 0.01 ? 6 : n < 1 ? 4 : 2);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      // An adjustment keeps its sign, so it edits the signed value.
      const res = await updateCashTransaction(tx.id, { amount: type === "adjustment" ? (Number(tx.amount) < 0 ? -Math.abs(Number(amount.replace(",", "."))) : amount) : amount, date, note });
      if (!res.ok) return void toast.error(res.error);
      setEditing(false);
    });
  };

  if (editing) {
    return (
      <li className="py-2.5">
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <Input aria-label={t("common.amountIn", { currency })} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28" autoFocus />
          <Input aria-label={t("budget.expenseForm.date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Input aria-label={t("budget.expenseForm.note")} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("budget.expenseForm.note")} className="min-w-32 flex-1" />
          <Button type="submit" size="sm" disabled={pending}>
            {t("common.save")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{CASH_TX_META[type]?.label ?? tx.type}</span>
          <span className="num text-xs text-muted">{fmtDate(tx.date, "dd MMM yyyy")}</span>
        </p>
        {detail.length > 0 && <p className="truncate text-xs text-muted">{detail.join(" · ")}</p>}
        {effective && market && pay && got && (
          <p className="num text-xs text-muted">
            {tr("cash.cashTab.effectiveMarket", { from: got, rate: rate(effective), to: pay, market: rate(market) })}
          </p>
        )}
        {pct !== null && <p className="text-xs text-muted">{costSentence(pct)}</p>}
      </div>
      <span className="flex shrink-0 flex-col items-end">
        <span className={cn("num text-sm font-semibold", Number(tx.amount) > 0 && "text-visited")}>{signed(Number(tx.amount), currency)}</span>
        <span className={cn("num text-[11px] text-muted", balanceAfter < 0 && "text-danger")}>= {formatMoney(balanceAfter, currency)}</span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger className="-my-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("cash.transactionActions")}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil /> {t("common.edit")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={async () => {
              if (!(await confirm({ title: t("cash.deleteTransaction"), description: DELETE_NOTE[type], confirmLabel: t("budget.quickSpend.delete") }))) return;
              start(async () => {
                const res = await deleteCashTransaction(tx.id);
                if (!res.ok) return void toast.error(res.error);
                toast.success(t("cash.history.deleted"), {
                  action: {
                    label: t("cash.wallets.undo"),
                    onClick: () =>
                      void restoreCashTransactions(res.data).then((r) => {
                        if (!r.ok) toast.error(r.error);
                        else toast.success(t("cash.history.restored"));
                      }),
                  },
                });
              });
            }}
          >
            <Trash2 /> {t("budget.quickSpend.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

type Action = "withdraw" | "exchange" | "received" | "adjustment" | "edit";

function WalletCard({ wallet, wallets, expenses, baseCurrency, onAction, onSpend, startOpen }: { wallet: WalletView; wallets: WalletView[]; expenses: Expense[]; baseCurrency: string; onAction: (a: Action) => void; onSpend?: () => void; startOpen?: boolean }) {
  const tl = useTranslations();
  const confirm = useConfirm();
  const [open, setOpen] = useState(Boolean(startOpen));
  const [filter, setFilter] = useState("all");
  const [, start] = useTransition();
  const history = useMemo(() => walletHistory(wallet.transactions).reverse(), [wallet.transactions]);
  const series = useMemo(() => balanceSeries(wallet.transactions), [wallet.transactions]);
  const active = FILTERS.find((f) => f.value === filter);
  const visible = active ? history.filter((h) => active.types.includes(h.tx.type as CashTxType)) : history;
  const used = FILTERS.filter((f) => wallet.transactions.some((t) => f.types.includes(t.type as CashTxType)));
  const allTx = wallets.flatMap((w) => w.transactions.map((t) => ({ t, currency: w.currency })));
  const counterpart = (tx: CashTransaction) => (tx.linked_transaction_id ? (allTx.find((x) => x.t.id === tx.linked_transaction_id)?.currency ?? tx.counter_currency) : null);
  const actions: { label: string; icon: typeof Landmark; run: () => void }[] = [
    { label: tl("cash.withdraw"), icon: Landmark, run: () => onAction("withdraw") },
    { label: tl("cash.exchange"), icon: ArrowDownUp, run: () => onAction("exchange") },
    ...(onSpend ? [{ label: tl("cash.txType.spend"), icon: ShoppingBag, run: onSpend }] : []),
    { label: tl("cash.txType.received"), icon: Hand, run: () => onAction("received") },
    { label: tl("cash.adjust"), icon: Scale, run: () => onAction("adjustment") },
  ];

  return (
    <section className="card flex min-w-0 flex-col gap-3 p-5" aria-label={tl("cash.walletName", { currency: wallet.currency })}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="eyebrow truncate">{wallet.label ?? tl("cash.currencyCash", { currency: wallet.currency })}</p>
          <p className={cn("num mt-1 font-display text-[32px] font-semibold leading-none", wallet.balance < 0 && "text-danger")}>{formatMoney(wallet.balance, wallet.currency)}</p>
          <p className="num mt-1 text-xs text-muted">
            {wallet.currency !== baseCurrency && wallet.baseValue !== null ? `≈ ${formatMoney(wallet.baseValue, baseCurrency)} · ` : ""}
            {wallet.lastActivity ? tl("cash.lastActivity", { date: fmtDate(wallet.lastActivity, "dd MMM") }) : tl("cash.noActivity")}
          </p>
        </div>
        <Sparkline points={series} className="mt-2 hidden shrink-0 sm:block" />
        <DropdownMenu>
          <DropdownMenuTrigger className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={tl("cash.walletActionsNamed", { currency: wallet.currency })}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onAction("edit")}>
              <Pencil /> {tl("cash.labelAndAlert")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                start(async () => {
                  const res = await archiveWallet(wallet.id);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success(tl("cash.cashTab.walletArchived", { currency: wallet.currency }), { action: { label: tl("cash.wallets.undo"), onClick: () => void archiveWallet(wallet.id, false) } });
                })
              }
            >
              <Archive /> {tl("cash.wallets.archive")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              onSelect={async () => {
                if (!(await confirm({ title: tl("cash.deleteWalletTitle", { currency: wallet.currency }), description: tl("cash.deleteWalletBody"), confirmLabel: tl("cash.deleteWallet") }))) return;
                start(async () => {
                  const res = await deleteWallet(wallet.id);
                  if (!res.ok) toast.error(res.error);
                });
              }}
            >
              <Trash2 /> {tl("cash.deleteWallet")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {(wallet.low || wallet.balance < 0) && (
        <p className="inline-flex min-h-6 items-center gap-1 self-start rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium">
          <CircleAlert className="size-3 text-danger" /> {wallet.balance < 0 ? tl("cash.negative") : tl("cash.below", { amount: formatMoney(Number(wallet.low_balance_alert), wallet.currency) })}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tl("cash.walletActions")}>
        {actions.map((a) => (
          <Button key={a.label} variant="secondary" size="sm" onClick={a.run}>
            <a.icon /> {a.label}
          </Button>
        ))}
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-9 items-center justify-between border-t border-border pt-2 text-sm font-medium text-ink/80 hover:text-ink">
        {tr("units.transactions", { count: wallet.transactions.length })}
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="flex flex-col gap-2">
          <Sparkline points={series} className="sm:hidden" />
          {used.length > 1 && (
            <div className="scrollbar-none flex gap-1.5 overflow-x-auto" role="group" aria-label={tl("cash.filterTransactions")}>
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                {tl("common.all")}
              </FilterChip>
              {used.map((f) => (
                <FilterChip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label}
                </FilterChip>
              ))}
            </div>
          )}
          {visible.length ? (
            <ul className="divide-y divide-border">
              {visible.map((h) => (
                <TxRow key={h.tx.id} tx={h.tx} currency={wallet.currency} balanceAfter={h.balanceAfter} counterpart={counterpart(h.tx)} expense={h.tx.expense_id ? (expenses.find((e) => e.id === h.tx.expense_id) ?? null) : null} />
              ))}
            </ul>
          ) : (
            <p className="py-3 text-sm text-muted">{tl("common.nothingHereYet")}</p>
          )}
        </div>
      )}
    </section>
  );
}

/** The "Card" pseudo-wallet: no balance, just what was paid by card. */
function CardWallet({ expenses, baseCurrency }: { expenses: Expense[]; baseCurrency: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const { list, total } = useMemo(() => cardPayments(expenses), [expenses]);
  return (
    <section className="card flex min-w-0 flex-col gap-3 p-5" aria-label={t("cash.history.cardPayments")}>
      <div>
        <p className="eyebrow flex items-center gap-1.5">
          <CreditCard className="size-3.5" /> {t("cash.card")}
        </p>
        <p className="num mt-1 font-display text-[32px] font-semibold leading-none">{formatMoney(total, baseCurrency)}</p>
        <p className="mt-1 text-xs text-muted">{tr("cash.cashTab.paidByCard", { count: list.length })}</p>
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!list.length} className="flex min-h-9 items-center justify-between border-t border-border pt-2 text-sm font-medium text-ink/80 hover:text-ink disabled:opacity-50">
        {list.length ? t("cash.history.cardPayments") : t("cash.history.noCardPayments")}
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="divide-y divide-border">
          {list.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{e.title || t("cash.history.expense")}</span>
                <span className="num text-xs text-muted">
                  {fmtDate(e.date, "dd MMM yyyy")}
                  {e.card_label ? ` · ${e.card_label}` : ""}
                </span>
              </span>
              <span className="num shrink-0 text-right">
                <span className="block font-semibold">{formatMoney(Number(e.amount), e.currency)}</span>
                {e.currency !== baseCurrency && <span className="text-xs text-muted">{formatMoney(Number(e.amount_base), baseCurrency)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Cash needed for this trip": planned cash costs by currency, against the wallets, and what to bring. */
function CashPlanCard({ expenses, cash, currencies, rates, baseCurrency, margin }: { expenses: Expense[]; cash: CashData; currencies: TripCurrencies; rates: FxRates | null; baseCurrency: string; margin: number }) {
  const t = useTranslations();
  const plan = useMemo(() => {
    const needs = cashNeeds(expenses, { noCardCountries: new Map(Object.entries(currencies.noCard)), rates, baseCurrency });
    const balances: Record<string, number> = {};
    for (const w of cash.wallets) balances[w.currency] = (balances[w.currency] ?? 0) + w.balance;
    return cashPlan(needs, balances, { rates, baseCurrency, marginPct: margin, bringIn: currencies.bring.length ? currencies.bring : undefined });
  }, [expenses, currencies, rates, baseCurrency, margin, cash.wallets]);
  if (!plan.rows.length) return null;
  const money = (n: number, c: string) => formatMoney(n, c);
  return (
    <section className="card flex flex-col gap-3 p-5" aria-label={t("cash.plan.title")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">{t("cash.plan.title")}</h2>
        <span className="num text-sm text-muted">≈ {money(plan.needBase, baseCurrency)}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {plan.rows.map((r) => (
          <li key={r.currency} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
            <span className="num font-medium">
              {money(r.amount, r.currency)} <span className="font-normal text-muted">≈ {money(r.base, baseCurrency)}</span>
            </span>
            <span className={cn("num text-xs", r.short > 0 ? "font-medium text-danger" : "text-visited")}>
              {tr("cash.cashTab.haveNeed", { have: money(r.have, r.currency), need: money(r.amount, r.currency) })}
            </span>
          </li>
        ))}
      </ul>
      {plan.bring.length > 0 ? (
        <p className="rounded-lg bg-planned-soft px-3 py-2 text-sm">
          {tr.rich("cash.cashTab.bring", {
            amounts: fmtList(plan.bring.map((b) => money(b.amount, b.currency)), "disjunction"),
            margin,
            b: (c) => <span className="num font-semibold">{c}</span>,
            muted: (c) => <span className="text-muted">{c}</span>,
            link: (c) => (
              <Link href="/settings/travel#planning" className="underline underline-offset-2">
                {c}
              </Link>
            ),
          })}
        </p>
      ) : (
        <p className="text-sm text-visited">{t("cash.plan.covered")}</p>
      )}
      <p className="text-xs text-muted">{t("cash.plan.explain")}</p>
    </section>
  );
}

/** Budget tab "Cash": the cash plan, one card per currency for this trip, the card payments, and what getting cash cost. */
export function CashTab({
  cash,
  baseCurrency,
  trips,
  defaultTripId,
  onSpend,
  startOpen,
  expenses = [],
  currencies = { local: [], bring: [], noCard: {} },
  exchangeMargin = 3,
  rates = null,
}: {
  cash: CashData;
  baseCurrency: string;
  trips: TripOpt[];
  defaultTripId: string | null;
  onSpend?: (wallet: WalletView) => void;
  startOpen?: boolean;
  expenses?: Expense[];
  currencies?: TripCurrencies;
  exchangeMargin?: number;
  rates?: FxRates | null;
  span?: TripSpan;
  today?: string;
}) {
  const t = useTranslations();
  const [dialog, setDialog] = useState<{ action: Action; wallet: WalletView } | null>(null);
  const [creating, setCreating] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const [pending, start] = useTransition();
  const close = (o: boolean) => !o && setDialog(null);
  const taken = cash.wallets.map((w) => w.currency);
  const tripExpenses = useMemo(() => (cash.tripId ? expenses.filter((e) => e.trip_id === cash.tripId) : expenses), [expenses, cash.tripId]);
  const ensured = useRef(false);

  // The trip's own currency wallets are made, empty, the first time this tab opens.
  useEffect(() => {
    if (ensured.current || !cash.tripId) return;
    const missing = cash.fit.local.filter((c) => !taken.includes(c));
    ensured.current = true;
    if (missing.length) void ensureTripWallets(cash.tripId, missing);
  }, [cash.tripId, cash.fit.local, taken]);

  const addWallet = (currency: string) =>
    start(async () => {
      const res = await createWallet({ currency }, cash.tripId);
      if (!res.ok) toast.error(res.error);
    });

  return (
    <div className="flex flex-col gap-4">
      <CashPlanCard expenses={tripExpenses} cash={cash} currencies={currencies} rates={rates} baseCurrency={baseCurrency} margin={exchangeMargin} />
      {cash.wallets.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-stretch">
          <div className="card flex flex-col gap-1 p-4">
            <span className="flex items-center gap-2 text-[13px] text-muted">
              <Banknote className="size-4 text-visited" /> {t("cash.onHand")}
            </span>
            <span className="num font-display text-[24px] font-semibold leading-none">{formatMoney(cash.cashOnHand, baseCurrency)}</span>
            {cash.unconverted.length > 0 && <span className="text-xs text-muted">{tr("cash.withoutRates", { currencies: fmtList(cash.unconverted) })}</span>}
          </div>
          <div className="card flex flex-col gap-1 p-4">
            <span className="flex items-center gap-2 text-[13px] text-muted">
              <Receipt className="size-4 text-accent" /> {t("cash.feesPaid")}
            </span>
            <span className="num font-display text-[24px] font-semibold leading-none">{formatMoney(cash.feesPaid, baseCurrency)}</span>
          </div>
          <Button variant="secondary" onClick={() => setCreating(true)} className="col-span-2 h-auto min-h-11 sm:col-span-1">
            <Plus /> {t("cash.newWallet")}
          </Button>
        </div>
      )}
      {cash.fit.missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label={t("cash.cashTab.suggestedWallets")}>
          <span className="text-muted">{t("cash.wallets.suggested")}</span>
          {cash.fit.missing.map((c) => (
            <FilterChip key={c} disabled={pending} onClick={() => addWallet(c)}>
              <Plus /> {t("cash.walletName", { currency: c })}
            </FilterChip>
          ))}
        </div>
      )}
      {cash.wallets.length ? (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {cash.fit.main.map((w) => (
            <WalletCard key={w.id} wallet={w} wallets={cash.wallets} expenses={expenses} baseCurrency={baseCurrency} startOpen={startOpen} onAction={(action) => setDialog({ action, wallet: w })} onSpend={onSpend ? () => onSpend(w) : undefined} />
          ))}
          <CardWallet expenses={tripExpenses} baseCurrency={baseCurrency} />
        </div>
      ) : (
        <EmptyState icon={Wallet} title={t("cash.emptyTitle")} description={t("cash.emptyDescription")} action={<Button onClick={() => setCreating(true)}><Plus /> {t("cash.addWallet")}</Button>} />
      )}
      {cash.fit.other.length > 0 && (
        <section className="flex flex-col gap-2" aria-label={t("cash.wallets.otherLabel")}>
          <button type="button" onClick={() => setShowOther((o) => !o)} aria-expanded={showOther} className="flex items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-ink">
            <ChevronDown className={cn("size-4 transition-transform", showOther && "rotate-180")} /> {t("cash.cashTab.otherWallets", { otherCount: cash.fit.other.length })}
          </button>
          {showOther && (
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {cash.fit.other.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    {w.label ?? t("cash.currencyCash", { currency: w.currency })} <span className="num text-muted">· {formatMoney(w.balance, w.currency)}</span>
                  </span>
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const res = await archiveWallet(w.id);
                          if (!res.ok) toast.error(res.error);
                        })
                      }
                    >
                      <Archive /> {t("cash.wallets.archive")}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ArchiveRestore className="size-3.5" /> {t("cash.cashTab.emptyWalletsCurrenciesTripDoesnt")}
          </p>
        </section>
      )}
      {dialog?.action === "withdraw" && <WithdrawDialog open onOpenChange={close} wallet={dialog.wallet} baseCurrency={baseCurrency} trips={trips} defaultTripId={cash.tripId ?? defaultTripId} />}
      {dialog?.action === "exchange" && <ExchangeDialog open onOpenChange={close} wallet={dialog.wallet} wallets={cash.wallets} trips={trips} defaultTripId={cash.tripId ?? defaultTripId} baseCurrency={baseCurrency} />}
      {(dialog?.action === "received" || dialog?.action === "adjustment") && <EntryDialog open onOpenChange={close} wallet={dialog.wallet} mode={dialog.action} />}
      {dialog?.action === "edit" && <WalletDialog open onOpenChange={close} wallet={dialog.wallet} baseCurrency={baseCurrency} taken={taken} />}
      {creating && <WalletDialog open onOpenChange={setCreating} baseCurrency={baseCurrency} taken={taken} tripId={cash.tripId} />}
    </div>
  );
}
