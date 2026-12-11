"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Pencil, Wallet } from "lucide-react";
import { toast } from "sonner";
import { saveCityBudgetCap } from "@/actions/cities";
import type { CityBudget } from "@/lib/city-page";
import { localAmount, budgetBar } from "@/lib/country-budget";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import type { ExpenseCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SectionTitle } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const metaOf = (c: string) => EXPENSE_CATEGORY_META[c as ExpenseCategory] ?? EXPENSE_CATEGORY_META.other;

/** Inline cap editor: a number saves it, an empty field removes it. */
function CapEditor({ cityId, cap, onDone }: { cityId: string; cap: number | null; onDone: () => void }) {
  const t = useTranslations();
  const [value, setValue] = useState(cap ? String(cap) : "");
  const [pending, start] = useTransition();
  const save = () => {
    const n = value.trim() === "" ? null : Number(value.replace(",", "."));
    if (n !== null && (!Number.isFinite(n) || n <= 0)) return void toast.error(t("cities.budget.capInvalid"));
    start(async () => {
      const res = await saveCityBudgetCap(cityId, n);
      if (!res.ok) return void toast.error(res.error);
      onDone();
    });
  };
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Input autoFocus inputMode="decimal" aria-label={t("cities.budget.capLabel")} placeholder={t("cities.budget.capPlaceholder")} value={value} onChange={(e) => setValue(e.target.value)} className="h-9 w-28" />
      <Button size="sm" type="submit" disabled={pending}>
        {t("common.save")}
      </Button>
      <Button size="sm" variant="ghost" type="button" onClick={onDone}>
        {t("common.cancel")}
      </Button>
    </form>
  );
}

/**
 * Estimated against spent against the city's cap, a stacked bar by category, the three biggest lines, and a
 * link to the country budget filtered to this city. Amounts are in the base currency; the local currency is
 * shown muted beside them.
 */
export function CityBudgetCard({ budget, cityId, budgetHref, baseCurrency, fx }: { budget: CityBudget; cityId: string; budgetHref: string; baseCurrency: string; fx: { rate: number; code: string } | null }) {
  const tx = useTranslations();
  const [editing, setEditing] = useState(false);
  const money = (n: number) => formatMoney(n, baseCurrency);
  const local = (n: number) => (fx ? localAmount(n, fx.rate, fx.code) : null);
  const bar = budgetBar({ spent: budget.spent, estimated: budget.estimated, cap: budget.cap ?? 0 });
  const total = budget.byCategory.reduce((s, c) => s + c.total, 0);
  const tiles: { label: string; value: number; tone?: string }[] = [
    { label: tx("cities.budget.estimated"), value: budget.estimated },
    { label: tx("cities.budget.spent"), value: budget.spent },
  ];
  return (
    <section className="card p-5" aria-labelledby="budget-title" data-testid="city-budget-card">
      <SectionTitle>
        <span id="budget-title" className="flex items-center gap-2">
          <Wallet className="size-5 text-accent" /> {tx("cities.budget.title")}
        </span>
      </SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0">
            <p className="text-xs text-muted">{t.label}</p>
            <p className="num break-words font-display text-lg font-semibold leading-tight">{money(t.value)}</p>
            {local(t.value) && <p className="num text-[11px] text-muted">{local(t.value)}</p>}
          </div>
        ))}
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-xs text-muted">
            {tx("cities.budget.capLabel")}
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className="grid size-6 place-items-center rounded-md text-muted hover:bg-ink/5" aria-label={budget.cap ? tx("cities.budget.editCap") : tx("cities.budget.setCap")}>
                <Pencil className="size-3" />
              </button>
            )}
          </p>
          {editing ? (
            <CapEditor cityId={cityId} cap={budget.cap} onDone={() => setEditing(false)} />
          ) : budget.cap ? (
            <>
              <p className="num break-words font-display text-lg font-semibold leading-tight">{money(budget.cap)}</p>
              {local(budget.cap) && <p className="num text-[11px] text-muted">{local(budget.cap)}</p>}
            </>
          ) : (
            <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-accent">
              {tx("cities.cityBudgetCard.setCap")}
            </button>
          )}
        </div>
      </div>

      {budget.estimated > 0 || budget.spent > 0 || budget.cap ? (
        <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-ink/8 dark:bg-white/8" role="img" aria-label={budget.cap ? tr("cities.budget.summaryCap", { spent: money(budget.spent), estimated: money(budget.estimated), cap: money(budget.cap) }) : tr("cities.budget.summary", { spent: money(budget.spent), estimated: money(budget.estimated) })}>
          <span className="absolute inset-y-0 start-0 bg-visited" style={{ width: `${bar.spent}%` }} />
          <span className="absolute inset-y-0 bg-planned" style={{ left: `${bar.spent}%`, width: `${bar.estimated}%` }} />
          {bar.cap !== null && <span className={cn("absolute inset-y-[-2px] w-0.5", bar.over ? "bg-danger" : "bg-ink")} style={{ left: `calc(${Math.min(bar.cap, 100)}% - 1px)` }} />}
        </div>
      ) : null}
      {budget.cap && budget.estimated > budget.cap && <p className="mt-1.5 text-xs font-medium text-danger">{tr("cities.budget.overCap", { amount: money(budget.estimated - budget.cap) })}</p>}

      {total > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs text-muted">{tx("cities.budget.estimates")}</p>
          <div className="flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={budget.byCategory.map((c) => `${metaOf(c.category).label} ${money(c.total)}`).join(", ")}>
            {budget.byCategory.map((c) => (
              <span key={c.category} style={{ width: `${(c.total / total) * 100}%`, background: metaOf(c.category).color }} title={`${metaOf(c.category).label}: ${money(c.total)}`} />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            {budget.byCategory.slice(0, 5).map((c) => (
              <li key={c.category} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: metaOf(c.category).color }} /> {metaOf(c.category).label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {budget.top.length > 0 ? (
        <ol className="mt-4 flex flex-col divide-y divide-border" aria-label={tx("cities.budget.biggest")}>
          {budget.top.map((t) => {
            const Icon = EXPENSE_CATEGORY_ICON[t.category as ExpenseCategory] ?? EXPENSE_CATEGORY_ICON.other;
            return (
              <li key={t.id} className="flex items-center gap-2.5 py-2 text-sm first:pt-0">
                <Icon className="size-4 shrink-0" style={{ color: metaOf(t.category).color }} />
                <span className="min-w-0 flex-1 truncate">
                  {t.title} {t.kind === "actual" && <span className="text-xs text-muted">· {tr("cities.budget.spentSuffix")}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span className="num">{money(t.amount)}</span>
                  {local(t.amount) && <span className="num text-[11px] text-muted">{local(t.amount)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-4 rounded-xl bg-surface-2 px-3 py-3 text-sm text-muted">{tx("cities.budget.empty")}</p>
      )}
      <Link href={budgetHref} className="mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-accent">
        {tx("cities.budget.openCountry")} <ArrowRight className="size-3.5" />
      </Link>
    </section>
  );
}
