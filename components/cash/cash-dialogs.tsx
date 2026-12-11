"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createWallet, recordCashEntry, recordExchange, recordWithdrawal, updateWallet } from "@/actions/cash";
import { costOverMid, costSentence, effectiveRate, totalPaid, type WalletView } from "@/lib/cash";
import { exchangeFee } from "@/lib/budget";
import { Checkbox } from "@/components/ui/misc";
import { todayIso } from "@/lib/dates";
import { CURRENCIES, formatMoney, rateToBase } from "@/lib/money";
import { useRates } from "@/hooks/use-rates";
import { SubmitButton } from "@/components/forms/form-bits";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export type TripOpt = { id: string; title: string };

const num = (s: string) => Number(s.replace(",", ".")) || 0;

function CurrencySelect({ id, value, onChange, label }: { id?: string; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {(CURRENCIES as readonly string[]).includes(value) ? null : <option value={value}>{value}</option>}
      {CURRENCIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </NativeSelect>
  );
}

function TripField({ trips, value, onChange, needed }: { trips: TripOpt[]; value: string; onChange: (v: string) => void; needed: boolean }) {
  const tx = useTranslations();
  if (!needed) return null;
  return (
    <Field label={tx("cash.feeTrip")} htmlFor="cash-trip" hint={tx("cash.feeTripHint")}>
      <NativeSelect id="cash-trip" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{tx("common.pickTrip")}</option>
        {trips.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** Effective rate against mid-market, updated as I type. */
function RateNote({ paid, paidCurrency, received, receivedCurrency, fee, feeCurrency }: { paid: number; paidCurrency: string; received: number; receivedCurrency: string; fee: number; feeCurrency: string }) {
  const t = useTranslations();
  const { rates } = useRates(paidCurrency, paidCurrency !== receivedCurrency);
  const mid = rateToBase(rates, receivedCurrency);
  const effective = effectiveRate(totalPaid({ paid, paidCurrency, receivedCurrency, fee, feeCurrency, mid }), received);
  if (!effective) return null;
  const sentence = costSentence(costOverMid(effective, mid));
  return (
    <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
      <span className="num">
        1 {paidCurrency} = {(1 / effective).toFixed(1 / effective < 10 ? 4 : 2)} {receivedCurrency}
      </span>
      <span className="text-muted"> {fee > 0 ? t("cash.rate.withFee") : t("cash.rate.effective")}</span>
      <br />
      <span className={sentence ? "font-medium" : "text-muted"}>{sentence ?? t("cash.rate.none")}</span>
      {sentence && rates?.approximate && <span className="text-muted"> {t("cash.rate.approximate")}</span>}
    </p>
  );
}

type Common = { open: boolean; onOpenChange: (o: boolean) => void };

function Shell({ open, onOpenChange, title, description, formId, pending, submit, children }: Common & { title: string; description?: string; formId: string; pending: boolean; submit: string; children: React.ReactNode }) {
  const t = useTranslations();
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <SubmitButton form={formId} pending={pending}>
            {submit}
          </SubmitButton>
        </>
      }
    >
      {children}
    </ResponsiveDialog>
  );
}

export function WithdrawDialog({ wallet, baseCurrency, trips, defaultTripId, ...common }: Common & { wallet: WalletView; baseCurrency: string; trips: TripOpt[]; defaultTripId: string | null }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [received, setReceived] = useState("");
  const [charged, setCharged] = useState("");
  const [cardCurrency, setCardCurrency] = useState(baseCurrency);
  const [fee, setFee] = useState("");
  const [feeCurrency, setFeeCurrency] = useState(baseCurrency);
  const [date, setDate] = useState(todayIso());
  const [tripId, setTripId] = useState(defaultTripId ?? "");
  const hasFee = num(fee) > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await recordWithdrawal({ wallet_id: wallet.id, date, received, charged, charged_currency: cardCurrency, fee, fee_currency: hasFee ? feeCurrency : null, trip_id: hasFee ? tripId : null });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("cash.addedToWalletAmount", { amount: formatMoney(num(received), wallet.currency) }));
      common.onOpenChange(false);
    });
  };

  return (
    <Shell {...common} title={t("cash.withdrawTitle", { currency: wallet.currency })} description={t("cash.withdrawDescription")} formId="withdraw-form" pending={pending} submit={t("cash.saveWithdrawal")}>
      <form id="withdraw-form" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        <Field label={t("cash.cashReceived", { currency: wallet.currency })} htmlFor="w-received">
          <Input id="w-received" autoFocus inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="20000" required />
        </Field>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <Field label={t("cash.chargedOnCard")} htmlFor="w-charged">
            <Input id="w-charged" inputMode="decimal" value={charged} onChange={(e) => setCharged(e.target.value)} placeholder="150" required />
          </Field>
          <Field label={t("common.currency")} htmlFor="w-card-cur">
            <CurrencySelect id="w-card-cur" label={t("cash.cardCurrency")} value={cardCurrency} onChange={(v) => { setCardCurrency(v); setFeeCurrency(v); }} />
          </Field>
        </div>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <Field label={t("cash.atmOrBankFee")} htmlFor="w-fee" hint={t("cash.feeEmptyHint")}>
            <Input id="w-fee" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" />
          </Field>
          <Field label={t("common.currency")} htmlFor="w-fee-cur">
            <CurrencySelect id="w-fee-cur" label={t("cash.feeCurrency")} value={feeCurrency} onChange={setFeeCurrency} />
          </Field>
        </div>
        <RateNote paid={num(charged)} paidCurrency={cardCurrency} received={num(received)} receivedCurrency={wallet.currency} fee={num(fee)} feeCurrency={feeCurrency} />
        <Field label={t("budget.expenseForm.date")} htmlFor="w-date">
          <Input id="w-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <TripField trips={trips} value={tripId} onChange={setTripId} needed={hasFee} />
      </form>
    </Shell>
  );
}

/** The exchange against the market rate: the effective rate, the market one, and what the difference cost. */
function ExchangeNote({ given, givenCurrency, received, receivedCurrency, baseCurrency }: { given: number; givenCurrency: string; received: number; receivedCurrency: string; baseCurrency: string }) {
  const t = useTranslations();
  const { rates } = useRates(givenCurrency, givenCurrency !== receivedCurrency);
  const { rates: baseRates } = useRates(baseCurrency, givenCurrency !== baseCurrency);
  const market = rateToBase(rates, receivedCurrency);
  const toBase = givenCurrency === baseCurrency ? 1 : rateToBase(baseRates, givenCurrency);
  const fee = market ? exchangeFee({ given, received, market, givenRateToBase: toBase }) : null;
  if (!given || !received) return null;
  const per = (n: number) => (1 / n).toFixed(1 / n < 10 ? 4 : 2);
  return (
    <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
      <span className="num">
        {tr("cash.cashDialogs.effective", { from: givenCurrency, rate: per(given / received), to: receivedCurrency })}
      </span>
      {market ? (
        <>
          <br />
          <span className="num text-muted">
            {tr(rates?.approximate ? "cash.cashDialogs.marketApprox" : "cash.cashDialogs.market", { from: givenCurrency, rate: per(market), to: receivedCurrency })}
          </span>
          <br />
          {fee && fee.feeGiven > 0 ? (
            <span className="num font-medium">
              {tr("cash.exchangeFeeNote.fee", { amount: fee.feeBase !== null ? formatMoney(fee.feeBase, baseCurrency) : formatMoney(fee.feeGiven, givenCurrency), percent: fee.pct })}
            </span>
          ) : (
            <span className="font-medium text-visited">{t("cash.cashDialogs.betterThanMarketRate")}</span>
          )}
        </>
      ) : (
        <span className="text-muted"> · {tr("cash.cashDialogs.noMarketRate")}</span>
      )}
    </p>
  );
}

export function ExchangeDialog({ wallet, wallets, trips, defaultTripId, baseCurrency, ...common }: Common & { wallet: WalletView; wallets: WalletView[]; trips: TripOpt[]; defaultTripId: string | null; baseCurrency: string }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [fromId, setFromId] = useState(wallet.id);
  const [fromAmount, setFromAmount] = useState("");
  const [toCurrency, setToCurrency] = useState(wallets.find((w) => w.id !== wallet.id)?.currency ?? (wallet.currency === "USD" ? "EUR" : "USD"));
  const [toAmount, setToAmount] = useState("");
  const [recordFee, setRecordFee] = useState(true);
  const [date, setDate] = useState(todayIso());
  const [tripId, setTripId] = useState(defaultTripId ?? "");
  const from = wallets.find((w) => w.id === fromId) ?? wallet;
  const newWallet = !wallets.some((w) => w.currency === toCurrency);
  const overdraw = num(fromAmount) > from.balance;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await recordExchange({ from_wallet_id: fromId, from_amount: fromAmount, to_currency: toCurrency, to_amount: toAmount, date, record_fee: recordFee, trip_id: recordFee ? tripId || null : null });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("cash.exchanged", { from: formatMoney(num(fromAmount), from.currency), to: formatMoney(num(toAmount), toCurrency) }));
      common.onOpenChange(false);
    });
  };

  return (
    <Shell {...common} title={t("cash.exchangeTitle")} description={t("cash.cashDialogs.whatGaveWhatGotDifference")} formId="exchange-form" pending={pending} submit={t("cash.saveExchange")}>
      <form id="exchange-form" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <Field label={t("cash.iGave")} htmlFor="x-from" hint={overdraw ? t("cash.moreThanWallet", { amount: formatMoney(from.balance, from.currency) }) : undefined}>
            <Input id="x-from" autoFocus inputMode="decimal" value={fromAmount} onChange={(e) => setFromAmount(e.target.value)} required />
          </Field>
          <Field label={t("cash.fromWallet")} htmlFor="x-from-w">
            <NativeSelect id="x-from-w" value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.currency}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <Field label={t("cash.iGot")} htmlFor="x-to" hint={newWallet ? t("cash.walletCreatedHint", { currency: toCurrency }) : undefined}>
            <Input id="x-to" inputMode="decimal" value={toAmount} onChange={(e) => setToAmount(e.target.value)} required />
          </Field>
          <Field label={t("cash.toWallet")} htmlFor="x-to-c">
            <CurrencySelect id="x-to-c" label={t("cash.toCurrency")} value={toCurrency} onChange={setToCurrency} />
          </Field>
        </div>
        {from.currency !== toCurrency ? <ExchangeNote given={num(fromAmount)} givenCurrency={from.currency} received={num(toAmount)} receivedCurrency={toCurrency} baseCurrency={baseCurrency} /> : <p className="text-sm text-danger" role="alert">{t("cash.twoCurrencies")}</p>}
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={recordFee} onCheckedChange={(v) => setRecordFee(v === true)} className="mt-0.5" />
          <span>
            {tr("cash.exchangeFeeNote.record")}
            <span className="block text-xs text-muted">{t("cash.cashDialogs.comparedTodaysMarketRate")}</span>
          </span>
        </label>
        <Field label={t("budget.expenseForm.date")} htmlFor="x-date">
          <Input id="x-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <TripField trips={trips} value={tripId} onChange={setTripId} needed={recordFee} />
      </form>
    </Shell>
  );
}

/** "Received" adds an amount; "Adjust" sets the balance to what I counted and records the difference. */
export function EntryDialog({ wallet, mode, ...common }: Common & { wallet: WalletView; mode: "received" | "adjustment" }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayIso());
  const counted = mode === "adjustment";
  const diff = counted && value !== "" ? num(value) - wallet.balance : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await recordCashEntry({ wallet_id: wallet.id, type: mode, date, amount: counted ? (diff ?? 0) : value, note });
      if (!res.ok) return void toast.error(res.error);
      toast.success(counted ? t("cash.balanceUpdated") : t("cash.addedToWallet"));
      common.onOpenChange(false);
    });
  };

  return (
    <Shell {...common} title={counted ? t("cash.adjustTitle", { currency: wallet.currency }) : t("cash.receivedTitle", { currency: wallet.currency })} description={counted ? t("cash.currentBalance", { amount: formatMoney(wallet.balance, wallet.currency) }) : t("cash.receivedDescription")} formId="entry-form" pending={pending} submit={t("common.save")}>
      <form id="entry-form" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        <Field label={counted ? t("cash.counted") : t("budget.toolbar.amount")} htmlFor="e-amount" hint={diff !== null ? tr("cash.cashDialogs.differenceOf", { amount: `${diff > 0 ? "+" : ""}${formatMoney(diff, wallet.currency)}` }) : undefined}>
          <Input id="e-amount" autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("budget.expenseForm.date")} htmlFor="e-date">
            <Input id="e-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label={t("budget.expenseForm.note")} htmlFor="e-note">
            <Input id="e-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </form>
    </Shell>
  );
}

/** New wallet, or edit the label and low-balance alert of an existing one. */
export function WalletDialog({ wallet, baseCurrency, taken, tripId, ...common }: Common & { wallet?: WalletView | null; baseCurrency: string; taken: string[]; tripId?: string | null }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const first = [baseCurrency, ...CURRENCIES].find((c) => !taken.includes(c)) ?? "USD";
  const [currency, setCurrency] = useState(wallet?.currency ?? first);
  const [label, setLabel] = useState(wallet?.label ?? "");
  const [alert, setAlert] = useState(wallet?.low_balance_alert != null ? String(wallet.low_balance_alert) : "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = wallet ? await updateWallet(wallet.id, { label, low_balance_alert: alert }) : await createWallet({ currency, label, low_balance_alert: alert }, tripId);
      if (!res.ok) return void toast.error(res.error);
      common.onOpenChange(false);
    });
  };

  return (
    <Shell {...common} title={wallet ? t("cash.walletName", { currency: wallet.currency }) : t("cash.newWallet")} description={wallet ? undefined : t("cash.newWalletDescription")} formId="wallet-form" pending={pending} submit={wallet ? t("common.save") : t("cash.createWallet")}>
      <form id="wallet-form" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        {!wallet && (
          <Field label={t("common.currency")} htmlFor="wallet-cur">
            <NativeSelect id="wallet-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.filter((c) => !taken.includes(c)).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field label={t("cash.labelOptional")} htmlFor="wallet-label">
          <Input id="wallet-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("cash.labelPlaceholder")} />
        </Field>
        <Field label={t("cash.warnBelow")} htmlFor="wallet-alert" hint={t("cash.warnBelowHint")}>
          <Input id="wallet-alert" inputMode="decimal" value={alert} onChange={(e) => setAlert(e.target.value)} />
        </Field>
      </form>
    </Shell>
  );
}
