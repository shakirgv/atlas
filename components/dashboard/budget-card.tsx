"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { createExpense } from "@/actions/expenses";
import type { BudgetSummary, TodayAllowance } from "@/lib/budget";
import { TodayCard, type TodayItem } from "@/components/budget/today-card";
import { categoryGroups, type CategoryGroup, type dailyBudget } from "@/lib/dashboard-budget";
import { todayIso } from "@/lib/dates";
import { currencySymbol, EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Panel } from "./panel";

export type BudgetExtras = {
  /** The destination's currency and how many of it one base unit buys (null: no rate right now). */
  local: { code: string; rate: number | null } | null;
  daily: ReturnType<typeof dailyBudget>;
  /** The trip a quick expense goes to. */
  quick: { tripId: string; tripCountryId: string | null; title: string } | null;
  /** While the trip is on: today's allowance and today's spending. */
  today?: { allowance: TodayAllowance; items: TodayItem[] } | null;
  /** Set when "All trips" is selected, to say which trip the per-day figure and the form are about. */
  tripLabel: string | null;
};

function Money({ label, value, currency, local, strong, danger, empty }: { label: string; value: number; currency: string; local: BudgetExtras["local"]; strong?: boolean; danger?: boolean; empty?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">
        <span className={cn("num block whitespace-nowrap", strong ? "font-semibold" : "font-medium", danger && "text-danger")}>{empty ? "—" : formatMoney(value, currency)}</span>
        {local?.rate && !empty ? <span className="num block whitespace-nowrap text-xs text-muted">≈ {formatMoney(value * local.rate, local.code, { decimals: 0 })}</span> : null}
      </dd>
    </div>
  );
}

function StackedBar({ label, groups, pick, max, currency }: { label: string; groups: CategoryGroup[]; pick: "planned" | "actual"; max: number; currency: string }) {
  const parts = groups.filter((g) => g[pick] > 0);
  const total = parts.reduce((s, g) => s + g[pick], 0);
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-xs text-muted">{label}</span>
      <div
        role="img"
        aria-label={`${label} costs: ${parts.map((g) => `${g.label} ${formatMoney(g[pick], currency)}`).join(", ") || "none"}`}
        className="h-3 min-w-0 flex-1 overflow-hidden rounded-[4px] bg-ink/5"
      >
        <div className="flex h-full gap-0.5" style={{ width: `${max ? (total / max) * 100 : 0}%` }}>
          {parts.map((g) => (
            <span key={g.key} title={`${g.label}: ${formatMoney(g[pick], currency)}`} className="h-full min-w-0.5" style={{ flexGrow: g[pick], flexBasis: 0, background: g.color }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Breakdown({ budget, currency }: { budget: BudgetSummary; currency: string }) {
  const t = useTranslations();
  const groups = categoryGroups(budget.byCategory);
  const max = Math.max(budget.planned, budget.spent);
  if (!max) return null;
  const money = (n: number) => formatMoney(n, currency, { compact: n >= 10000 });
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <StackedBar label={t("dashboard.budget.estimated")} groups={groups} pick="planned" max={max} currency={currency} />
      <StackedBar label={t("dashboard.budget.spent")} groups={groups} pick="actual" max={max} currency={currency} />
      <ul className="mt-1 flex flex-col gap-1 text-xs">
        {groups
          .filter((g) => g.planned > 0 || g.actual > 0)
          .map((g) => (
            <li key={g.key} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: g.color }} />
              <span className="min-w-0 flex-1 truncate">{g.label}</span>
              <span className="num whitespace-nowrap text-muted">
                {money(g.planned)} {t("cities.list.estimatedShort")}{g.actual > 0 && <span className="text-ink"> · {t("dashboard.budget.spentShort", { amount: money(g.actual) })}</span>}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function QuickExpense({ quick, currency }: { quick: NonNullable<BudgetExtras["quick"]>; currency: string }) {
  const t = useTranslations();
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const value = Number(amount.trim().replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) return setError(t("validation.amountAboveZero"));
    setError(null);
    start(async () => {
      const res = await createExpense({
        trip_id: quick.tripId,
        trip_country_id: quick.tripCountryId,
        city_id: null,
        date: todayIso(),
        title: note,
        category,
        kind: "actual",
        amount: value,
        currency,
        fx_rate: 1,
        notes: null,
        payment_method: "card",
        wallet_id: null,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("dashboard.budget.quickAdded", { amount: formatMoney(value, currency) }));
      setAmount("");
      setNote("");
    });
  };

  return (
    <form onSubmit={submit} noValidate className="mt-auto flex flex-col gap-2 border-t border-border pt-3" aria-label={t("dashboard.budget.quickExpense")}>
      <p className="text-xs font-medium text-muted">{t("dashboard.budget.quickExpense")}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted">
            {currencySymbol(currency)}
          </span>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            placeholder="0.00"
            aria-label={t("common.amountIn", { currency })}
            aria-invalid={Boolean(error)}
            className={currencySymbol(currency).length > 1 ? "pl-12" : "pl-7"}
          />
        </div>
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} aria-label={t("common.category")}>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EXPENSE_CATEGORY_META[c].label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex gap-2">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder={t("common.noteOptional")} aria-label={t("budget.expenseForm.note")} className="min-w-0 flex-1" />
        <Button type="submit" disabled={pending} className="shrink-0">
          {pending && <Loader2 className="animate-spin" />} {t("common.add")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

export function BudgetCard({ budget, currency, cash, extras }: { budget: BudgetSummary; currency: string; cash: { onHand: number; fees: number } | null; extras: BudgetExtras }) {
  const t = useTranslations();
  const { local, daily, quick, tripLabel, today } = extras;
  const none = !budget.totalBudget;
  return (
    <Panel title={t("dashboard.budget.title")} icon={Wallet} action={<Link href="/budget" className="text-sm font-medium text-accent">{t("common.details")}</Link>} className="h-full">
      <div className="flex flex-1 flex-col gap-3">
        <dl className="flex flex-col gap-2 text-sm">
          <Money label={t("dashboard.budget.totalBudget")} value={budget.totalBudget} currency={currency} local={local} empty={none} />
          <Money label={t("dashboard.budget.estimatedCosts")} value={budget.planned} currency={currency} local={local} />
          <Money label={t("dashboard.budget.spent")} value={budget.spent} currency={currency} local={local} />
          <div className="border-t border-border pt-2">
            <Money label={t("dashboard.budget.afterEstimates")} value={budget.afterEstimates} currency={currency} local={local} strong empty={none} danger={!none && budget.afterEstimates < 0} />
          </div>
        </dl>
        {local && !local.rate && <p className="text-xs text-muted">{t("dashboard.budget.rateUnavailable", { currency: local.code })}</p>}
        {today && <TodayCard compact today={today.allowance} items={today.items} currency={currency} tripId={quick?.tripId ?? null} tripCountryId={quick?.tripCountryId} />}
        {daily && !today && (
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted">{t("dashboard.budget.perDay")}{tripLabel ? ` · ${tripLabel}` : ""}</span>
              <span className={cn("num font-display text-lg font-semibold", daily.short && "text-danger")}>{formatMoney(daily.perDay, currency)}</span>
            </p>
            <p className="text-xs text-muted">{daily.short ? t("dashboard.budget.alreadyExceeded") : t("dashboard.budgetCard.afterFlightsAccommodationOver", { days: tr("units.days", { count: daily.days }) })}</p>
          </div>
        )}
        <Breakdown budget={budget} currency={currency} />
        {cash && (
          <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
            <Link href="/budget?tab=cash" className="flex justify-between gap-3 hover:text-accent">
              <span className="text-muted">{t("dashboard.budget.cashOnHand")}</span>
              <span className="num whitespace-nowrap font-medium">{formatMoney(cash.onHand, currency)}</span>
            </Link>
            {cash.fees > 0 && (
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t("dashboard.budget.feesPaid")}</span>
                <span className="num whitespace-nowrap font-medium">{formatMoney(cash.fees, currency)}</span>
              </div>
            )}
          </div>
        )}
        {quick && <QuickExpense quick={quick} currency={currency} />}
        {quick && tripLabel && <p className="-mt-1 text-xs text-muted">{t("dashboard.budget.savedTo", { trip: quick.title })}</p>}
      </div>
    </Panel>
  );
}
