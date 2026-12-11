"use client";
import { tr } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { listWalletOptions, type WalletOption } from "@/actions/cash";
import { createExpense, updateExpense } from "@/actions/expenses";
import { expenseSchema, type z } from "@/lib/validation";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, type Expense } from "@/lib/types";
import { CURRENCIES, EXPENSE_CATEGORY_META, formatMoney, rateToBase, round2 } from "@/lib/money";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { primaryCurrency } from "@/lib/countries";
import { todayIso } from "@/lib/dates";
import { placeOnDate, stayDays } from "@/lib/stay";
import { recentCombos, SCOPE_NAMES, type BudgetRow, type Combo } from "@/lib/budget";
import { receiptFields } from "@/lib/receipt-parse";
import { scanReceipt } from "@/lib/receipt-image";
import { cn } from "@/lib/utils";

import { useRates } from "@/hooks/use-rates";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useConfirm } from "@/components/ui/confirm";
import { useDefaultTripId, useWorkspace, type ExpensePreset } from "@/components/shell/workspace";
import { ChoiceChips, MoreDetails, SubmitButton } from "./form-bits";
import { DatePicker } from "./date-picker";
import { addReceipts, pickReceiptFiles } from "@/components/budget/receipts";
import { CARD_LABEL_KEY } from "@/components/budget/mark-paid-dialog";
import { Camera, Loader2, Paperclip, ScanLine, X } from "lucide-react";

type In = z.input<typeof expenseSchema>;
type Out = z.output<typeof expenseSchema>;
const LAST_CURRENCY_KEY = "atlas:last-currency";
const RECENT_KEY = "atlas:recent-expenses";

/** The last saved expenses, kept in the browser, for the "recent" chips. */
function recentRows(): BudgetRow[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as BudgetRow[];
  } catch {
    return [];
  }
}
function rememberRow(row: BudgetRow) {
  localStorage.setItem(RECENT_KEY, JSON.stringify([row, ...recentRows()].slice(0, 20)));
}

/** "Where" in one select: a country, or one of the two pseudo-scopes. */
const whereOf = (scope: string | null | undefined, countryId: string | null | undefined) => (scope === "transit" || scope === "trip" ? scope : (countryId ?? ""));

export function ExpenseSheet({
  open,
  onOpenChange,
  expense,
  tripCountryId,
  cashFrom,
  receiptCount = 0,
  preset,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  expense?: Expense | null;
  tripCountryId?: string | null;
  /** Opened from a wallet's "Spend": starts as a cash payment from that wallet. */
  cashFrom?: { id: string; currency: string } | null;
  /** Receipts the expense being edited already has. */
  receiptCount?: number;
  preset?: ExpensePreset;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const confirm = useConfirm();
  const defaultTrip = useDefaultTripId();
  const base = ws.baseCurrency;
  const { rates, error: ratesError } = useRates(base, open);
  const [pending, start] = useTransition();
  const [count, setCount] = useState(0);
  const amountRef = useRef<HTMLInputElement | null>(null);
  const extra = expense as (Expense & { scope?: string | null; per_day_rate?: number | null; per_day_days?: number | null; card_label?: string | null }) | null | undefined;

  const initialCountry = expense?.trip_country_id ?? tripCountryId ?? "";
  const estimating = !expense && preset?.kind === "planned";
  const today = todayIso();

  const startValues = (): In => {
    const country = ws.countries.find((c) => c.id === initialCountry);
    const tripId = expense?.trip_id ?? country?.trip_id ?? defaultTrip ?? "";
    // An estimate has no day it was paid on, so it starts on the first day of the stay.
    const date = expense?.date ?? preset?.date ?? (estimating ? country?.arrive_date : null) ?? today;
    // A new expense takes its place from the date when none was given.
    const auto = !expense && !initialCountry && !preset?.cityId ? placeOnDate(date, tripId, ws.countries, ws.cities).best : null;
    const countryId = initialCountry || auto?.countryId || "";
    const currency = (() => {
      if (expense) return expense.currency;
      if (cashFrom) return cashFrom.currency;
      if (preset?.currency) return preset.currency;
      const fromCountry = primaryCurrency(ws.countries.find((x) => x.id === countryId)?.country_code);
      if (fromCountry) return fromCountry;
      if (typeof window !== "undefined") return localStorage.getItem(LAST_CURRENCY_KEY) ?? base;
      return base;
    })();
    const perDay = Boolean(extra?.per_day_rate);
    return {
      trip_id: tripId,
      trip_country_id: countryId,
      city_id: expense?.city_id ?? preset?.cityId ?? auto?.cityId ?? "",
      date,
      // Note and the old "Details" are one field now: an older row shows both, a line apart.
      title: [expense?.title ?? preset?.title ?? "", expense?.notes ?? ""].filter((x) => x.trim()).join("\n"),
      category: (expense?.category as Out["category"]) ?? preset?.category ?? "food",
      kind: (expense?.kind as Out["kind"]) ?? preset?.kind ?? "actual",
      amount: perDay ? extra!.per_day_rate! : (expense?.amount ?? preset?.amount ?? ""),
      currency,
      fx_rate: expense?.fx_rate ?? 1,
      notes: "",
      payment_method: (expense?.payment_method as Out["payment_method"]) ?? (cashFrom ? "cash" : "card"),
      wallet_id: expense?.wallet_id ?? cashFrom?.id ?? "",
      scope: (extra?.scope as Out["scope"]) ?? null,
      per_day_rate: extra?.per_day_rate ?? null,
      per_day_days: extra?.per_day_days ?? null,
      card_label: extra?.card_label ?? (typeof window !== "undefined" ? (localStorage.getItem(CARD_LABEL_KEY) ?? "") : ""),
    };
  };

  const form = useForm<In, unknown, Out>({ resolver: zodResolver(expenseSchema), defaultValues: startValues() });
  const { register, handleSubmit, control, watch, setValue, formState, reset } = form;
  const amount = Number(String(watch("amount") ?? "").replace(",", ".")) || 0;
  const currency = watch("currency");
  const fxRate = Number(watch("fx_rate")) || 0;
  const tripId = watch("trip_id");
  const countryId = watch("trip_country_id");
  const cityId = watch("city_id");
  const date = watch("date");
  const scope = watch("scope");
  const [manualRate, setManualRate] = useState(Boolean(expense && expense.currency !== base));
  const payment = watch("payment_method");
  const kind = watch("kind");
  const walletId = watch("wallet_id");
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [pendingReceipts, setPendingReceipts] = useState<File[]>([]);
  const [autoPlace, setAutoPlace] = useState(!expense && !tripCountryId && !preset?.cityId);
  const [perDay, setPerDay] = useState(Boolean(extra?.per_day_rate));
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<Set<string>>(new Set());
  const [combos, setCombos] = useState<Combo[]>([]);
  const cashPaid = payment === "cash" && kind === "actual";
  const walletChoices = wallets.filter((w) => w.currency === currency);
  const wallet = walletChoices.find((w) => w.id === walletId) ?? walletChoices[0] ?? null;
  // On an edit, the amount already counted in the balance comes back before comparing.
  const alreadySpent = expense?.payment_method === "cash" && expense.kind === "actual" && expense.wallet_id === wallet?.id ? Number(expense.amount) : 0;
  const afterSpend = wallet ? wallet.balance + alreadySpent - amount : null;
  const hl = (field: string) => (scanned.has(field) ? "ring-2 ring-accent/60 rounded-xl" : undefined);

  const place = useMemo(() => placeOnDate(date, tripId, ws.countries, ws.cities), [date, tripId, ws.countries, ws.cities]);
  const city = ws.cities.find((c) => c.id === cityId);
  const stay = city ? stayDays(city.arrive_date, city.depart_date) : null;
  const days = perDay ? (Number(watch("per_day_days")) || stay || 0) : 0;
  const dayWhere = place.best ? (ws.cities.find((c) => c.id === place.best!.cityId)?.name ?? ws.countries.find((c) => c.id === place.best!.countryId)?.name ?? "") : "";
  const dayNote = place.day ? (dayWhere ? tx("common.dayNumberWhere", { day: place.day, where: dayWhere }) : tx("common.dayNumber", { day: place.day })) : null;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void listWalletOptions(tripId || null).then((res) => {
      if (alive && res.ok) setWallets(res.data);
    });
    return () => {
      alive = false;
    };
  }, [open, tripId]);

  // A wallet holds one currency, so the choice follows the expense's currency.
  useEffect(() => {
    const next = payment === "cash" ? (walletChoices.find((w) => w.id === walletId)?.id ?? walletChoices[0]?.id ?? "") : "";
    if ((walletId ?? "") !== next) setValue("wallet_id", next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment, currency, wallets]);

  // Reset the form each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    reset(startValues());
    setCount(0);
    setScanned(new Set());
    setPerDay(Boolean(extra?.per_day_rate));
    setAutoPlace(!expense && !tripCountryId && !preset?.cityId);
    setCombos(expense ? [] : recentCombos(recentRows().filter((r) => r.trip_id === (startValues().trip_id || r.trip_id)), 3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense?.id]);

  // While the place is automatic, it follows the date.
  useEffect(() => {
    if (!autoPlace || scope === "transit" || scope === "trip") return;
    const best = place.best;
    if (!best) return;
    if (countryId !== best.countryId) setValue("trip_country_id", best.countryId);
    if ((cityId ?? "") !== (best.cityId ?? "")) setValue("city_id", best.cityId ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlace, place.best?.countryId, place.best?.cityId]);

  // Auto rate from the live table unless the user overrides it.
  const autoRate = useMemo(() => (currency === base ? 1 : rateToBase(rates, currency)), [currency, base, rates]);
  useEffect(() => {
    if (!manualRate && autoRate) setValue("fx_rate", Number(autoRate.toFixed(8)));
  }, [autoRate, manualRate, setValue]);
  const needsManual = currency !== base && !autoRate;

  const onWhereChange = (v: string) => {
    setAutoPlace(false);
    if (v === "transit" || v === "trip") {
      setValue("scope", v);
      setValue("trip_country_id", "");
      setValue("city_id", "");
      return;
    }
    // A country picked by hand counts there, even a flight between two countries.
    setValue("scope", v ? "country" : null);
    setValue("trip_country_id", v);
    setValue("city_id", "");
    const c = ws.countries.find((x) => x.id === v);
    const cur = primaryCurrency(c?.country_code);
    if (cur && !expense) setValue("currency", cur);
  };
  const pickStop = (o: { countryId: string; cityId: string | null }) => {
    setValue("trip_country_id", o.countryId);
    setValue("city_id", o.cityId ?? "");
    setValue("scope", null);
  };
  const applyCombo = (c: Combo) => {
    setValue("category", c.category);
    if (c.countryId) setValue("trip_country_id", c.countryId);
    setValue("city_id", c.cityId ?? "");
    setValue("payment_method", c.payment as Out["payment_method"]);
    if (c.currency) setValue("currency", c.currency);
    if (c.walletId) setValue("wallet_id", c.walletId);
    setAutoPlace(false);
    amountRef.current?.focus();
  };

  const onScan = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,application/pdf";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.type.startsWith("image/")) setPendingReceipts((p) => [...p, file]);
      setScanning(true);
      void scanReceipt(file).then((res) => {
        setScanning(false);
        if (!res.ok) return void toast.error(res.error, { description: file.type.startsWith("image/") ? tx("budget.receiptScan.stillAttached") : undefined });
        const { values, filled } = receiptFields(res.receipt);
        if (!filled.length) return void toast.info(tx("budget.receiptScan.nothing"));
        for (const [k, v] of Object.entries(values)) setValue(k as keyof In, v as never, { shouldValidate: true });
        if (values.currency) setManualRate(false);
        setValue("kind", "actual");
        setScanned(new Set(filled));
        toast.success(tx("budget.receiptScan.read"), { description: tx("budget.receiptScan.check") });
      });
    };
    input.click();
  };

  const countryOptions = ws.countries.filter((c) => c.trip_id === tripId);
  const cityOptions = ws.cities.filter((c) => c.trip_country_id === countryId);

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      if (values.currency !== base && needsManual && !manualRate) return void toast.error(tx("budget.expenseForm.rateRequired", { from: values.currency, to: base }));
      if (cashPaid && afterSpend !== null && afterSpend < 0) {
        const go = await confirm({ title: tx("budget.expenseForm.negativeTitle", { currency: values.currency }), description: tx("budget.expenseForm.negativeBody", { amount: formatMoney(afterSpend, values.currency), wallet: wallet?.label ?? `${values.currency} cash` }), confirmLabel: tx("budget.expenseForm.saveAnyway"), destructive: false });
        if (!go) return;
      }
      const daily = perDay && values.kind === "planned";
      if (daily && !days) return void toast.error(tx("budget.perDay.needDays"));
      const payload: In = {
        ...values,
        notes: "",
        per_day_rate: daily ? values.amount : null,
        per_day_days: daily ? days : null,
        amount: daily ? round2(values.amount * days) : values.amount,
        card_label: values.payment_method === "card" ? values.card_label : "",
      };
      const res = expense ? await updateExpense(expense.id, payload) : await createExpense(payload);
      if (!res.ok) return void toast.error(res.error);
      localStorage.setItem(LAST_CURRENCY_KEY, values.currency);
      if (values.payment_method === "card" && values.card_label?.trim()) localStorage.setItem(CARD_LABEL_KEY, values.card_label.trim());
      if (res.data?.needsMigration) toast.info(res.data.needsMigration);
      void listWalletOptions(tripId || null).then((r) => r.ok && setWallets(r.data));
      const savedId = expense?.id ?? res.data?.id;
      if (!expense && savedId) rememberRow({ id: savedId, trip_id: values.trip_id, trip_country_id: values.trip_country_id || null, city_id: values.city_id || null, category: values.category, kind: values.kind, amount_base: 0, date: values.date, payment_method: values.payment_method, wallet_id: values.wallet_id || null, currency: values.currency, created_at: new Date().toISOString() } as BudgetRow);
      const attach = (files: File[]) => {
        if (!savedId || !files.length) return;
        void addReceipts(ws.userId, savedId, files).then((n) => {
          if (n) toast.success(tr("budget.expenseForm.receiptsAttached", { count: n }));
        });
      };
      attach(pendingReceipts);
      const hadReceipts = pendingReceipts.length > 0;
      setPendingReceipts([]);
      setScanned(new Set());
      // A second chance right after saving; the picker stays usable once the form is closed.
      const receiptAction = !hadReceipts && savedId ? { label: tx("common.addReceipt"), onClick: () => pickReceiptFiles(attach) } : undefined;
      if (expense) {
        toast.success(tx("budget.expenseForm.updated"), { action: receiptCount ? undefined : receiptAction });
        onOpenChange(false);
        return;
      }
      if (cashFrom) {
        toast.success(tx("budget.expenseForm.spentCash", { amount: formatMoney(values.amount, values.currency) }), { action: receiptAction });
        onOpenChange(false);
        return;
      }
      toast.success(tx("budget.expenseForm.savedAmount", { amount: formatMoney(payload.amount as number, values.currency) }), { description: tx("budget.expenseForm.readyNext"), action: receiptAction });
      setCount((n) => n + 1);
      // Stay open for the next entry; keep trip/country/currency/kind/date.
      setValue("amount", "");
      setValue("title", "");
      amountRef.current?.focus();
    }),
  );

  const { ref: amountRegRef, ...amountReg } = register("amount");
  const where = whereOf(scope, countryId);
  const comboLabel = (c: Combo) => [EXPENSE_CATEGORY_META[c.category]?.label, ws.cities.find((x) => x.id === c.cityId)?.name, c.payment === "cash" ? tx("budget.payment.cash") : null].filter(Boolean).join(" · ");

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={expense ? (expense.kind === "planned" ? tx("budget.expenseForm.editEstimate") : tx("budget.expenseForm.editExpense")) : estimating ? tx("budget.expenseForm.addEstimate") : tx("common.addExpense")}
      description={count ? tx("budget.expenseForm.savedSession", { count }) : tx("budget.expenseForm.enterHint")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {count ? tx("common.done") : tx("common.cancel")}
          </Button>
          <SubmitButton form="expense-form" pending={pending}>
            {expense ? tx("common.saveChanges") : kind === "planned" ? tx("countries.budgetTab.saveEstimate") : tx("budget.expenseForm.saveExpense")}
          </SubmitButton>
        </>
      }
    >
      {!ws.trips.length ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">{tx("budget.expenseForm.createTripFirst")}</p>
      ) : (
        <form id="expense-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
          {combos.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label={tx("budget.expenseForm.recent")}>
              <span className="text-xs text-muted">{tx("budget.expenseForm.recent")}</span>
              {combos.map((c) => (
                <button key={`${c.category}-${c.cityId}-${c.walletId}-${c.payment}`} type="button" onClick={() => applyCombo(c)} className="h-8 rounded-full border border-border px-3 text-xs font-medium text-ink/80 hover:border-ink/30">
                  {comboLabel(c)}
                </button>
              ))}
            </div>
          )}
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <div role="radiogroup" aria-label={tx("budget.table.kind")} className="grid grid-cols-2 rounded-xl border border-border bg-surface-2 p-1">
                {(["actual", "planned"] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={field.value === k} onClick={() => field.onChange(k)} className={cn("h-9 rounded-lg text-sm font-medium text-muted transition-colors", field.value === k && "bg-surface text-ink shadow-sm ring-1 ring-border")}>
                    {k === "actual" ? tx("enums.expenseKind.spent") : tx("enums.expenseKind.estimated")}
                  </button>
                ))}
              </div>
            )}
          />
          {kind === "planned" && (
            <div role="radiogroup" aria-label={tx("budget.expenseForm.totalOrPerDay")} className="-mt-2 flex gap-1 text-xs">
              {[
                { v: false, label: tx("countries.budgetTab.total") },
                { v: true, label: tx("dashboard.budget.perDay") },
              ].map((o) => (
                <button key={o.label} type="button" role="radio" aria-checked={perDay === o.v} onClick={() => setPerDay(o.v)} className={cn("h-7 rounded-full px-3 font-medium ring-1 ring-border", perDay === o.v ? "bg-ink text-bg ring-ink" : "text-muted")}>
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <div className={cn("flex items-stretch gap-2", hl("amount"))}>
            <div className="relative flex-1">
              <Input
                {...amountReg}
                ref={(el) => {
                  amountRegRef(el);
                  amountRef.current = el;
                }}
                autoFocus
                inputMode="decimal"
                placeholder="0.00"
                aria-label={perDay && kind === "planned" ? tx("budget.perDay.amountPerDay") : tx("common.amount")}
                className="num h-14 text-[28px] font-semibold max-md:h-14 max-md:text-[28px]"
              />
              {perDay && kind === "planned" && <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted">{tx("budget.perDay.suffix")}</span>}
            </div>
            <NativeSelect {...register("currency")} aria-label={tx("common.currency")} className={cn("w-28 [&_[data-slot=select-trigger]]:h-14 [&_[data-slot=select-trigger]]:text-base [&_[data-slot=select-trigger]]:font-medium", hl("currency"))}>
              {[base, ...CURRENCIES.filter((c) => c !== base)].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </div>
          {formState.errors.amount && <p className="-mt-2 text-xs text-danger">{formState.errors.amount.message}</p>}
          {perDay && kind === "planned" && (
            <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>×</span>
              {stay ? (
                <span className="num">{tr("units.days", { count: stay })} {tx("places.duplicates.inCity", { city: city?.name ?? "" })}</span>
              ) : (
                <Input aria-label={tx("dateShift.days")} inputMode="numeric" className="h-8 w-20" placeholder={tx("budget.perDay.days")} {...register("per_day_days")} />
              )}
              <span className="num">= {formatMoney(round2(amount * (days || 0)), currency)}</span>
              {!city && <span className="text-xs">{tx("budget.perDay.pickCity")}</span>}
            </div>
          )}
          <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="num text-muted">
              {currency === base ? (
                tx("budget.expenseForm.inBase")
              ) : needsManual && !manualRate ? (
                tx("budget.expenseForm.noLiveRate")
              ) : (
                <>
                  ≈ <span className="font-medium text-ink">{formatMoney(round2(amount * (perDay && kind === "planned" ? days || 1 : 1) * fxRate), base)}</span>
                  <span className="ms-1.5 text-xs">
                    {tx(rates?.approximate ? "budget.expenseForm.rateLineApprox" : rates?.stale ? "budget.expenseForm.rateLineStale" : "budget.expenseForm.rateLine", { currency, base, rate: fxRate ? fmtNumber(fxRate, fxRate < 0.01 ? 6 : 4, fxRate < 0.01 ? 6 : 4) : "?" })}
                  </span>
                </>
              )}
            </span>
            {currency !== base && (
              <button type="button" onClick={() => setManualRate((m) => !m)} className="text-xs font-medium text-accent">
                {manualRate ? tx("budget.expenseForm.useLiveRate") : tx("budget.expenseForm.overrideRate")}
              </button>
            )}
          </div>
          {currency !== base && (manualRate || needsManual) && (
            <Field label={tx("budget.expenseForm.rateLabel", { from: currency, to: base })} htmlFor="fx" error={formState.errors.fx_rate?.message ?? (needsManual && !manualRate ? (ratesError ?? undefined) : undefined)}>
              <Input id="fx" inputMode="decimal" {...register("fx_rate")} onFocus={() => setManualRate(true)} />
            </Field>
          )}
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <ChoiceChips
                name="Category"
                value={field.value}
                onChange={field.onChange}
                className={hl("category")}
                options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY_META[c].label, icon: EXPENSE_CATEGORY_ICON[c], color: EXPENSE_CATEGORY_META[c].color }))}
              />
            )}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx("common.date")} htmlFor="exp-date" error={formState.errors.date?.message}>
              <Controller control={control} name="date" render={({ field }) => <DatePicker id="exp-date" value={field.value} onChange={field.onChange} note={dayNote} className={hl("date")} />} />
            </Field>
            <Field label={tx("common.note")} htmlFor="exp-title">
              <textarea id="exp-title" rows={1} placeholder={tx("budget.expenseForm.notePlaceholder")} {...register("title")} className={cn("field-sizing-content min-h-10 w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-ink/40", hl("title"))} />
            </Field>
          </div>
          <Controller
            control={control}
            name="payment_method"
            render={({ field }) => (
              <div role="radiogroup" aria-label={tx("bookings.form.payment")} className={cn("grid grid-cols-3 rounded-xl border border-border bg-surface-2 p-1", hl("payment_method"))}>
                {PAYMENT_METHODS.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={field.value === m} onClick={() => field.onChange(m)} className={cn("h-9 rounded-lg text-sm font-medium capitalize text-muted transition-colors", field.value === m && "bg-surface text-ink shadow-sm ring-1 ring-border")}>
                    {m}
                  </button>
                ))}
              </div>
            )}
          />
          {payment === "card" && kind === "actual" && (
            <Field label={tx("budget.expenseForm.card")} htmlFor="exp-card" hint={tx("budget.expenseForm.cardHint")}>
              <Input id="exp-card" placeholder={tx("budget.expenseForm.cardPlaceholder")} {...register("card_label")} />
            </Field>
          )}
          {payment === "cash" && (
            <div className="-mt-1 flex flex-col gap-1.5">
              {walletChoices.length > 0 && (
                <div role="radiogroup" aria-label={tx("budget.expenseForm.wallet")} className="flex flex-wrap gap-1.5">
                  {walletChoices.map((w) => (
                    <button key={w.id} type="button" role="radio" aria-checked={wallet?.id === w.id} onClick={() => setValue("wallet_id", w.id)} className={cn("num h-9 rounded-full border px-3 text-[13px] font-medium", wallet?.id === w.id ? "border-ink bg-ink text-bg" : "border-border text-ink/80", w.balance < 0 && wallet?.id !== w.id && "text-danger")}>
                      {w.label ?? tx("budget.expenseForm.currencyCash", { currency: w.currency })} · {formatMoney(w.balance, w.currency)}
                    </button>
                  ))}
                </div>
              )}
              {kind === "planned" ? (
                <p className="text-xs text-muted">{tx("budget.expenseForm.estimateKeepsCash")}</p>
              ) : !wallet ? (
                <p className="text-xs text-muted">{tx("budget.expenseForm.walletWillBeCreated", { currency })}</p>
              ) : afterSpend !== null && afterSpend < 0 ? (
                <p className="text-xs font-medium text-danger" role="alert">
                  {tx("budget.expenseForm.walletNegative", { currency, amount: formatMoney(afterSpend, currency) })}
                </p>
              ) : (
                <p className="num text-xs text-muted">
                  {tx("budget.expenseForm.walletAfter", { wallet: wallet.label ?? tx("budget.expenseForm.currencyCash", { currency }), amount: formatMoney(afterSpend ?? 0, currency) })}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button type="button" variant="secondary" size="sm" onClick={onScan} disabled={scanning}>
              {scanning ? <Loader2 className="animate-spin" /> : <ScanLine />} {scanning ? tx("budget.receiptScan.reading") : tx("budget.receiptScan.scan")}
            </Button>
            <Button type="button" variant="secondary" size="sm" className="md:hidden" onClick={() => pickReceiptFiles((f) => setPendingReceipts((p) => [...p, ...f]), true)}>
              <Camera /> {tx("budget.expenseForm.snapReceipt")}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => pickReceiptFiles((f) => setPendingReceipts((p) => [...p, ...f]))}>
              <Paperclip /> {tx("common.addReceipt")}
            </Button>
            {receiptCount > 0 && <span className="text-xs text-muted">{tx("budget.expenseForm.attached", { count: receiptCount })}</span>}
            {pendingReceipts.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 ps-2.5 pe-1 text-xs ring-1 ring-border">
                {tx("budget.expenseForm.toAttach", { count: pendingReceipts.length })}
                <button type="button" onClick={() => setPendingReceipts([])} className="grid size-6 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label={tx("budget.expenseForm.removeToAttach")}>
                  <X className="size-3" />
                </button>
              </span>
            )}
          </div>
          <MoreDetails label={tx("budget.expenseForm.where")} defaultOpen={Boolean(expense?.trip_country_id) || Boolean(preset) || ws.trips.length > 1 || autoPlace}>
            {ws.trips.length > 1 && (
              <Field label={tx("common.trip")} htmlFor="exp-trip" error={formState.errors.trip_id?.message}>
                <NativeSelect
                  id="exp-trip"
                  {...register("trip_id")}
                  onChange={(e) => {
                    setValue("trip_id", e.target.value);
                    setValue("trip_country_id", "");
                    setValue("city_id", "");
                    setValue("scope", null);
                    setAutoPlace(true);
                  }}
                >
                  {ws.trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            {place.options.length > 1 && scope !== "transit" && scope !== "trip" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted">{tx("budget.expenseForm.travelDay")}</span>
                {place.options.map((o) => {
                  const name = ws.cities.find((c) => c.id === o.cityId)?.name ?? ws.countries.find((c) => c.id === o.countryId)?.name;
                  const active = o.countryId === countryId && (o.cityId ?? "") === (cityId ?? "");
                  return (
                    <button key={`${o.countryId}-${o.cityId}`} type="button" onClick={() => pickStop(o)} className={cn("h-8 rounded-full border px-3 text-xs font-medium", active ? "border-ink bg-ink text-bg" : "border-border text-ink/80")}>
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={
                  <span className="inline-flex items-center gap-1.5">
                    {tx("common.country")}
                    {autoPlace && place.best && <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase text-accent">{tx("budget.expenseForm.autoBadge")}</span>}
                  </span>
                }
                htmlFor="exp-country"
              >
                <NativeSelect id="exp-country" value={where} onChange={(e) => onWhereChange(e.target.value)}>
                  <option value="">{tx("budget.expenseForm.wholeTrip")}</option>
                  {countryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                  <option value="transit">{SCOPE_NAMES.transit}</option>
                  <option value="trip">{SCOPE_NAMES.trip}</option>
                </NativeSelect>
              </Field>
              <Field label={tx("common.city")} htmlFor="exp-city">
                <NativeSelect
                  id="exp-city"
                  {...register("city_id")}
                  onChange={(e) => {
                    setAutoPlace(false);
                    setValue("city_id", e.target.value);
                  }}
                  disabled={!cityOptions.length}
                >
                  <option value="">—</option>
                  {cityOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </MoreDetails>
        </form>
      )}
    </ResponsiveDialog>
  );
}
