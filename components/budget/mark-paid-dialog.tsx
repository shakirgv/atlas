"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { listWalletOptions, type WalletOption } from "@/actions/cash";
import { markExpensePaid } from "@/actions/expenses";
import { PAYMENT_METHODS, type Expense } from "@/lib/types";
import { CURRENCIES, formatMoney, rateToBase, round2 } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useRates } from "@/hooks/use-rates";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Checkbox } from "@/components/ui/misc";
import { DatePicker } from "@/components/forms/date-picker";
import { SubmitButton } from "@/components/forms/form-bits";
import { addReceipts, pickReceiptFiles } from "@/components/budget/receipts";
import { Paperclip, X } from "lucide-react";

export const CARD_LABEL_KEY = "atlas:card-label";

/** "planned AZN 320 → actual AZN 342 (+22)": what an estimate turned out to cost. */
export function paidSummary(estimateBase: number, paidBase: number, currency: string) {
  const diff = round2(paidBase - estimateBase);
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
  return tr("budget.markPaid.varianceNote", { planned: formatMoney(estimateBase, currency), actual: formatMoney(paidBase, currency), diff: `${sign}${Math.abs(diff).toLocaleString("en", { maximumFractionDigits: 2 })}` });
}

/**
 * "Mark as paid": the estimate's amount, currency and payment filled in, ready to correct to what was really
 * paid. Paid in full turns the estimate into spending; "Only part of it" leaves the rest planned.
 */
export function MarkPaidDialog({ expense, baseCurrency, userId, duringTrip, today, onOpenChange }: { expense: Expense; baseCurrency: string; userId: string; duringTrip: boolean; today: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const { rates } = useRates(baseCurrency, true);
  const [pending, start] = useTransition();
  const [amount, setAmount] = useState(String(expense.amount));
  const [currency, setCurrency] = useState(expense.currency);
  const [date, setDate] = useState(duringTrip ? today : expense.date);
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>((expense.payment_method as (typeof PAYMENT_METHODS)[number]) ?? "card");
  const [cardLabel, setCardLabel] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem(CARD_LABEL_KEY) ?? "")));
  const [walletId, setWalletId] = useState(expense.wallet_id ?? "");
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [partial, setPartial] = useState(false);
  const [manualRate, setManualRate] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    let alive = true;
    void listWalletOptions(expense.trip_id).then((r) => alive && r.ok && setWallets(r.data));
    return () => {
      alive = false;
    };
  }, [expense.trip_id]);

  const autoRate = currency === baseCurrency ? 1 : currency === expense.currency ? (rateToBase(rates, currency) ?? Number(expense.fx_rate)) : rateToBase(rates, currency);
  const rate = manualRate != null ? Number(manualRate.replace(",", ".")) || 0 : (autoRate ?? 0);
  const value = Number(amount.replace(",", ".")) || 0;
  const paidBase = round2(value * rate);
  const estimateBase = Number(expense.amount_base);
  const choices = wallets.filter((w) => w.currency === currency);
  const wallet = choices.find((w) => w.id === walletId) ?? choices[0] ?? null;
  const after = method === "cash" && wallet ? wallet.balance - value : null;
  const diff = round2(paidBase - estimateBase);
  const currencies = useMemo(() => [...new Set([expense.currency, baseCurrency, ...CURRENCIES])], [expense.currency, baseCurrency]);

  const submit = () =>
    start(async () => {
      if (!value) return void toast.error(t("budget.markPaid.enterAmount"));
      if (!rate) return void toast.error(t("budget.expenseForm.rateRequired", { from: currency, to: baseCurrency }));
      const res = await markExpensePaid(expense.id, { amount: value, currency, fx_rate: rate, date, payment_method: method, wallet_id: method === "cash" ? (wallet?.id ?? "") : "", card_label: method === "card" ? cardLabel : "", partial });
      if (!res.ok) return void toast.error(res.error);
      if (method === "card" && cardLabel.trim()) localStorage.setItem(CARD_LABEL_KEY, cardLabel.trim());
      const r = res.data!;
      if (files.length) void addReceipts(userId, r.paidId, files);
      toast.success(r.full ? paidSummary(r.estimateBase, r.paidBase, baseCurrency) : t("budget.markPaid.partialSaved", { paid: formatMoney(r.paidBase, baseCurrency), remaining: formatMoney(r.remainingBase, baseCurrency) }), {
        description: r.needsMigration,
      });
      onOpenChange(false);
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("budget.markPaid.title")}
      description={t("budget.markPaid.description", { title: expense.title?.split("\n")[0] || t("budget.markPaid.estimate"), amount: formatMoney(estimateBase, baseCurrency) })}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <SubmitButton form="mark-paid-form" pending={pending}>
            {partial ? t("budget.markPaid.savePartial") : t("budget.markPaid.title")}
          </SubmitButton>
        </>
      }
    >
      <form
        id="mark-paid-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-4 pb-2"
      >
        <div className="flex items-stretch gap-2">
          <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={t("budget.markPaid.amountPaid")} className="num h-14 flex-1 text-[28px] font-semibold max-md:h-14 max-md:text-[28px]" />
          <NativeSelect value={currency} onChange={(e) => { setCurrency(e.target.value); setManualRate(null); }} aria-label={t("common.currency")} className="w-28 [&_[data-slot=select-trigger]]:h-14 [&_[data-slot=select-trigger]]:text-base [&_[data-slot=select-trigger]]:font-medium">
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </div>
        <p className="num -mt-2 text-sm text-muted">
          {currency !== baseCurrency && <>≈ {formatMoney(paidBase, baseCurrency)} · </>}
          {value > 0 && rate > 0 && !partial ? (
            <span className={cn("font-medium", diff > 0 ? "text-danger" : diff < 0 ? "text-success" : "text-ink")}>
              {diff === 0 ? t("budget.markPaid.exactly") : `${diff > 0 ? "+" : "−"}${formatMoney(Math.abs(diff), baseCurrency)} ${diff > 0 ? "over" : "under"} the estimate`}
            </span>
          ) : partial && value > 0 && rate > 0 ? (
            <span>{tr("budget.markPaid.staysPlanned", { amount: formatMoney(Math.max(0, round2(estimateBase - paidBase)), baseCurrency) })}</span>
          ) : null}
        </p>
        {currency !== baseCurrency && (
          <Field label={t("budget.expenseForm.rateLabel", { from: currency, to: baseCurrency })} htmlFor="paid-fx">
            <Input id="paid-fx" inputMode="decimal" value={manualRate ?? (autoRate ? String(Number(autoRate.toFixed(6))) : "")} onChange={(e) => setManualRate(e.target.value)} />
          </Field>
        )}
        <div role="radiogroup" aria-label={t("budget.markPaid.paidWith")} className="grid grid-cols-3 rounded-xl border border-border bg-surface-2 p-1">
          {PAYMENT_METHODS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={cn("h-9 rounded-lg text-sm font-medium capitalize text-muted transition-colors", method === m && "bg-surface text-ink shadow-sm ring-1 ring-border")}>
              {m}
            </button>
          ))}
        </div>
        {method === "card" && (
          <Field label={t("budget.expenseForm.card")} htmlFor="paid-card" hint={t("budget.expenseForm.cardHint")}>
            <Input id="paid-card" value={cardLabel} onChange={(e) => setCardLabel(e.target.value)} placeholder={t("budget.expenseForm.cardPlaceholder")} />
          </Field>
        )}
        {method === "cash" && (
          <div className="flex flex-col gap-1.5">
            {choices.length > 1 && (
              <NativeSelect aria-label={t("budget.expenseForm.wallet")} value={wallet?.id ?? ""} onChange={(e) => setWalletId(e.target.value)}>
                {choices.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label ?? t("budget.expenseForm.currencyCash", { currency: w.currency })} · {formatMoney(w.balance, w.currency)}
                  </option>
                ))}
              </NativeSelect>
            )}
            {!wallet ? (
              <p className="text-xs text-muted">{t("budget.expenseForm.walletWillBeCreated", { currency })}</p>
            ) : after !== null && after < 0 ? (
              <p className="text-xs font-medium text-danger" role="alert">
                {tr("budget.markPaid.walletBelowZero", { currency, amount: formatMoney(after, currency) })}
              </p>
            ) : (
              <p className="num text-xs text-muted">
                {tr("budget.markPaid.walletLeft", { wallet: wallet.label ?? t("budget.expenseForm.currencyCash", { currency }), amount: formatMoney(after ?? 0, currency) })}
              </p>
            )}
          </div>
        )}
        <Field label={t("budget.markPaid.paidOn")} htmlFor="paid-date">
          <DatePicker id="paid-date" value={date} onChange={(v) => setDate(v ?? today)} />
        </Field>
        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox checked={partial} onCheckedChange={(v) => setPartial(v === true)} className="mt-0.5" />
          <span>
            {t("budget.markPaid.partial")}
            <span className="block text-xs text-muted">{t("budget.markPaid.partialHint")}</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" variant="secondary" size="sm" onClick={() => pickReceiptFiles((f) => setFiles((p) => [...p, ...f]))}>
            <Paperclip /> {t("common.addReceipt")}
          </Button>
          {files.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 pl-2.5 pr-1 text-xs ring-1 ring-border">
              {tr("budget.markPaid.filesToAttach", { count: files.length })}
              <button type="button" onClick={() => setFiles([])} className="grid size-6 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label={t("budget.expenseForm.removeToAttach")}>
                <X className="size-3" />
              </button>
            </span>
          )}
        </div>
      </form>
    </ResponsiveDialog>
  );
}
