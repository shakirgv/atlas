"use client";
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
import { pluralize } from "@/lib/plural";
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
  { value: "withdrawal", label: "Withdrawals", types: ["withdrawal"] },
  { value: "exchange", label: "Exchanges", types: ["exchange_in", "exchange_out"] },
  { value: "spend", label: "Spending", types: ["spend"] },
  { value: "received", label: "Received", types: ["received"] },
  { value: "adjustment", label: "Adjustments", types: ["adjustment"] },
];

const DELETE_NOTE: Record<CashTxType, string> = {
  withdrawal: "Its fee expense is deleted too.",
  exchange_in: "The other side of the exchange and its fee expense are deleted too.",
  exchange_out: "The other side of the exchange and its fee expense are deleted too.",
  spend: "Its expense is deleted too.",
  received: "The wallet balance changes.",
  adjustment: "The wallet balance changes.",
};

/** A small line of the balance over time. */
function Sparkline({ points, className }: { points: { date: string; balance: number }[]; className?: string }) {
  if (points.length < 2) return null;
  const w = 120;
  const h = 32;
  const values = points.map((p) => p.balance);
  const min = Math.min(0, ...values);
  const max = Math.max(...values, min + 1);
  const xy = points.map((p, i) => `${((i / (points.length - 1)) * w).toFixed(1)},${(h - ((p.balance - min) / (max - min)) * h).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={cn("overflow-visible", className)} role="img" aria-label={`Balance from ${fmtDate(points[0]!.date)} to ${fmtDate(points.at(-1)!.date)}`}>
      {min < 0 && <line x1={0} x2={w} y1={h - ((0 - min) / (max - min)) * h} y2={h - ((0 - min) / (max - min)) * h} stroke="var(--border)" strokeDasharray="2 3" />}
      <polyline points={xy.join(" ")} fill="none" stroke="var(--visited)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function TxRow({ tx, currency, balanceAfter, counterpart, expense }: { tx: CashTransaction; currency: string; balanceAfter: number; counterpart: string | null; expense: Expense | null }) {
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
    counterpart ? (type === "exchange_out" ? `To ${counterpart}` : type === "exchange_in" ? `From ${counterpart}` : null) : null,
    tx.counter_amount && tx.counter_currency ? `${type === "withdrawal" ? "Card" : type === "exchange_in" ? "Gave" : "Got"} ${formatMoney(Number(tx.counter_amount), tx.counter_currency)}` : null,
    tx.fee_amount && tx.fee_currency ? `Fee ${formatMoney(Number(tx.fee_amount), tx.fee_currency)}` : null,
    expense ? `For: ${expense.title || "an expense"}` : null,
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
          <Input aria-label={`Amount in ${currency}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28" autoFocus />
          <Input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" className="min-w-32 flex-1" />
          <Button type="submit" size="sm" disabled={pending}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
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
            Effective 1 {got} = {rate(effective)} {pay} · market {rate(market)}
          </p>
        )}
        {pct !== null && <p className="text-xs text-muted">{costSentence(pct)}</p>}
      </div>
      <span className="flex shrink-0 flex-col items-end">
        <span className={cn("num text-sm font-semibold", Number(tx.amount) > 0 && "text-visited")}>{signed(Number(tx.amount), currency)}</span>
        <span className={cn("num text-[11px] text-muted", balanceAfter < 0 && "text-danger")}>= {formatMoney(balanceAfter, currency)}</span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger className="-my-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label="Transaction actions">
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={async () => {
              if (!(await confirm({ title: "Delete this transaction?", description: DELETE_NOTE[type], confirmLabel: "Delete" }))) return;
              start(async () => {
                const res = await deleteCashTransaction(tx.id);
                if (!res.ok) return void toast.error(res.error);
                toast.success("Transaction deleted", {
                  action: {
                    label: "Undo",
                    onClick: () =>
                      void restoreCashTransactions(res.data).then((r) => {
                        if (!r.ok) toast.error(r.error);
                        else toast.success("Transaction restored");
                      }),
                  },
                });
              });
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

type Action = "withdraw" | "exchange" | "received" | "adjustment" | "edit";

function WalletCard({ wallet, wallets, expenses, baseCurrency, onAction, onSpend, startOpen }: { wallet: WalletView; wallets: WalletView[]; expenses: Expense[]; baseCurrency: string; onAction: (a: Action) => void; onSpend?: () => void; startOpen?: boolean }) {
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
    { label: "Withdraw", icon: Landmark, run: () => onAction("withdraw") },
    { label: "Exchange", icon: ArrowDownUp, run: () => onAction("exchange") },
    ...(onSpend ? [{ label: "Spend", icon: ShoppingBag, run: onSpend }] : []),
    { label: "Received", icon: Hand, run: () => onAction("received") },
    { label: "Adjust", icon: Scale, run: () => onAction("adjustment") },
  ];

  return (
    <section className="card flex min-w-0 flex-col gap-3 p-5" aria-label={`${wallet.currency} wallet`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="eyebrow truncate">{wallet.label ?? `${wallet.currency} cash`}</p>
          <p className={cn("num mt-1 font-display text-[32px] font-semibold leading-none", wallet.balance < 0 && "text-danger")}>{formatMoney(wallet.balance, wallet.currency)}</p>
          <p className="num mt-1 text-xs text-muted">
            {wallet.currency !== baseCurrency && wallet.baseValue !== null ? `≈ ${formatMoney(wallet.baseValue, baseCurrency)} · ` : ""}
            {wallet.lastActivity ? `Last activity ${fmtDate(wallet.lastActivity, "dd MMM")}` : "No activity yet"}
          </p>
        </div>
        <Sparkline points={series} className="mt-2 hidden shrink-0 sm:block" />
        <DropdownMenu>
          <DropdownMenuTrigger className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={`${wallet.currency} wallet actions`}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onAction("edit")}>
              <Pencil /> Label and alert
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                start(async () => {
                  const res = await archiveWallet(wallet.id);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success(`${wallet.currency} wallet archived`, { action: { label: "Undo", onClick: () => void archiveWallet(wallet.id, false) } });
                })
              }
            >
              <Archive /> Archive
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              onSelect={async () => {
                if (!(await confirm({ title: `Delete the ${wallet.currency} wallet?`, description: "Its transactions are deleted. Expenses stay in your budget.", confirmLabel: "Delete wallet" }))) return;
                start(async () => {
                  const res = await deleteWallet(wallet.id);
                  if (!res.ok) toast.error(res.error);
                });
              }}
            >
              <Trash2 /> Delete wallet
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {(wallet.low || wallet.balance < 0) && (
        <p className="inline-flex min-h-6 items-center gap-1 self-start rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium">
          <CircleAlert className="size-3 text-danger" /> {wallet.balance < 0 ? "Balance is negative" : `Below ${formatMoney(Number(wallet.low_balance_alert), wallet.currency)}`}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Wallet actions">
        {actions.map((a) => (
          <Button key={a.label} variant="secondary" size="sm" onClick={a.run}>
            <a.icon /> {a.label}
          </Button>
        ))}
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-9 items-center justify-between border-t border-border pt-2 text-sm font-medium text-ink/80 hover:text-ink">
        {pluralize(wallet.transactions.length, "transaction")}
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="flex flex-col gap-2">
          <Sparkline points={series} className="sm:hidden" />
          {used.length > 1 && (
            <div className="scrollbar-none flex gap-1.5 overflow-x-auto" role="group" aria-label="Filter transactions">
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                All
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
            <p className="py-3 text-sm text-muted">Nothing here yet.</p>
          )}
        </div>
      )}
    </section>
  );
}

/** The "Card" pseudo-wallet: no balance, just what was paid by card. */
function CardWallet({ expenses, baseCurrency }: { expenses: Expense[]; baseCurrency: string }) {
  const [open, setOpen] = useState(false);
  const { list, total } = useMemo(() => cardPayments(expenses), [expenses]);
  return (
    <section className="card flex min-w-0 flex-col gap-3 p-5" aria-label="Card payments">
      <div>
        <p className="eyebrow flex items-center gap-1.5">
          <CreditCard className="size-3.5" /> Card
        </p>
        <p className="num mt-1 font-display text-[32px] font-semibold leading-none">{formatMoney(total, baseCurrency)}</p>
        <p className="mt-1 text-xs text-muted">Paid by card · {pluralize(list.length, "payment")}</p>
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!list.length} className="flex min-h-9 items-center justify-between border-t border-border pt-2 text-sm font-medium text-ink/80 hover:text-ink disabled:opacity-50">
        {list.length ? "Card payments" : "No card payments yet"}
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="divide-y divide-border">
          {list.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{e.title || "Expense"}</span>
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
  const plan = useMemo(() => {
    const needs = cashNeeds(expenses, { noCardCountries: new Map(Object.entries(currencies.noCard)), rates, baseCurrency });
    const balances: Record<string, number> = {};
    for (const w of cash.wallets) balances[w.currency] = (balances[w.currency] ?? 0) + w.balance;
    return cashPlan(needs, balances, { rates, baseCurrency, marginPct: margin, bringIn: currencies.bring.length ? currencies.bring : undefined });
  }, [expenses, currencies, rates, baseCurrency, margin, cash.wallets]);
  if (!plan.rows.length) return null;
  const money = (n: number, c: string) => formatMoney(n, c);
  return (
    <section className="card flex flex-col gap-3 p-5" aria-label="Cash needed for this trip">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">Cash needed for this trip</h2>
        <span className="num text-sm text-muted">≈ {money(plan.needBase, baseCurrency)}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {plan.rows.map((r) => (
          <li key={r.currency} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
            <span className="num font-medium">
              {money(r.amount, r.currency)} <span className="font-normal text-muted">≈ {money(r.base, baseCurrency)}</span>
            </span>
            <span className={cn("num text-xs", r.short > 0 ? "font-medium text-danger" : "text-visited")}>
              You have {money(r.have, r.currency)} · need {money(r.amount, r.currency)}
            </span>
          </li>
        ))}
      </ul>
      {plan.bring.length > 0 ? (
        <p className="rounded-lg bg-planned-soft px-3 py-2 text-sm">
          Bring ≈ <span className="num font-semibold">{plan.bring.map((b) => money(b.amount, b.currency)).join(" or ")}</span> to exchange
          <span className="text-muted">
            {" "}
            (rates with a {margin}% exchange margin,{" "}
            <Link href="/settings/travel#planning" className="underline underline-offset-2">
              change it in Settings
            </Link>
            ).
          </span>
        </p>
      ) : (
        <p className="text-sm text-visited">Your wallets cover the cash this trip needs.</p>
      )}
      <p className="text-xs text-muted">Counts estimates paid in cash and, where my cards don&apos;t work, food, transport, activities and shopping.</p>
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
              <Banknote className="size-4 text-visited" /> Cash on hand
            </span>
            <span className="num font-display text-[24px] font-semibold leading-none">{formatMoney(cash.cashOnHand, baseCurrency)}</span>
            {cash.unconverted.length > 0 && <span className="text-xs text-muted">Without {cash.unconverted.join(", ")}: no rate right now</span>}
          </div>
          <div className="card flex flex-col gap-1 p-4">
            <span className="flex items-center gap-2 text-[13px] text-muted">
              <Receipt className="size-4 text-accent" /> Fees paid
            </span>
            <span className="num font-display text-[24px] font-semibold leading-none">{formatMoney(cash.feesPaid, baseCurrency)}</span>
          </div>
          <Button variant="secondary" onClick={() => setCreating(true)} className="col-span-2 h-auto min-h-11 sm:col-span-1">
            <Plus /> New wallet
          </Button>
        </div>
      )}
      {cash.fit.missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Suggested wallets">
          <span className="text-muted">Suggested for this trip:</span>
          {cash.fit.missing.map((c) => (
            <FilterChip key={c} disabled={pending} onClick={() => addWallet(c)}>
              <Plus /> {c} wallet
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
        <EmptyState icon={Wallet} title="Track your cash" description="One wallet per currency: what you hold, what ATMs charge you and your real exchange rate." action={<Button onClick={() => setCreating(true)}><Plus /> Add a wallet</Button>} />
      )}
      {cash.fit.other.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Other wallets">
          <button type="button" onClick={() => setShowOther((o) => !o)} aria-expanded={showOther} className="flex items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-ink">
            <ChevronDown className={cn("size-4 transition-transform", showOther && "rotate-180")} /> Other wallets ({cash.fit.other.length})
          </button>
          {showOther && (
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {cash.fit.other.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    {w.label ?? `${w.currency} cash`} <span className="num text-muted">· {formatMoney(w.balance, w.currency)}</span>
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
                      <Archive /> Archive
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ArchiveRestore className="size-3.5" /> Empty wallets in currencies this trip doesn&apos;t use.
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
