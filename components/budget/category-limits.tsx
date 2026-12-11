"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { setCategoryLimits } from "@/actions/budget";
import type { CategoryLimits, CategoryTotals } from "@/lib/budget";
import { EXPENSE_CATEGORY_META, formatMoney, round2 } from "@/lib/money";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { CapBar } from "./country-caps";

/**
 * "Category limits": an optional ceiling per category (food, activities…), checked against spent + planned.
 * Click an amount to change it; an empty value removes the limit.
 */
export function CategoryLimitsCard({ totals, limits, currency, tripId }: { totals: CategoryTotals[]; limits: CategoryLimits; currency: string; tripId: string | null }) {
  const tx = useTranslations();
  const rows = totals.filter((t) => t.actual + t.planned > 0 || limits[t.category]);
  const withLimit = rows.filter((r) => limits[r.category]).length;
  if (!rows.length) return null;
  return (
    <section className="card p-5 lg:col-span-12" aria-label={tx("budget.categoryLimits.title")}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">{tx("budget.categoryLimits.title")}</h2>
        <p className="text-xs text-muted">{withLimit ? tx("budget.categoryLimits.against") : tripId ? tx("budget.categoryLimits.optional") : tx("budget.categoryLimits.pickTrip")}</p>
      </div>
      <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((r) => (
          <LimitRowItem key={r.category} row={r} limit={limits[r.category] ?? 0} currency={currency} tripId={tripId} />
        ))}
      </ul>
    </section>
  );
}

function LimitRowItem({ row, limit, currency, tripId }: { row: CategoryTotals; limit: number; currency: string; tripId: string | null }) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(limit ? String(limit) : "");
  const [pending, start] = useTransition();
  const meta = EXPENSE_CATEGORY_META[row.category];
  const Icon = EXPENSE_CATEGORY_ICON[row.category];
  const committed = round2(row.actual + row.planned);
  const over = limit ? round2(committed - limit) : 0;

  const save = () => {
    const next = value.trim() === "" ? null : Number(value.replace(",", "."));
    if (next !== null && (!Number.isFinite(next) || next < 0)) return void toast.error(t("budget.categoryLimits.invalid"));
    setEditing(false);
    if ((next ?? 0) === limit || !tripId) return;
    start(async () => {
      const res = await setCategoryLimits(tripId, { [row.category]: next });
      if (!res.ok) return void toast.error(res.error);
      toast.success(next ? t("budget.categoryLimits.saved", { category: meta.label, amount: formatMoney(next, currency) }) : t("budget.categoryLimits.removed", { category: meta.label }));
    });
  };

  return (
    <li className={cn("flex flex-col gap-1.5", pending && "opacity-60")}>
      <div className="flex items-center gap-2 text-sm">
        <span className="grid size-6 place-items-center rounded-md" style={{ background: `color-mix(in oklab, ${meta.color} 18%, transparent)`, color: meta.color }}>
          <Icon className="size-3.5" />
        </span>
        <span className="flex-1 font-medium">{meta.label}</span>
        {editing ? (
          <Input
            autoFocus
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") {
                setValue(limit ? String(limit) : "");
                setEditing(false);
              }
            }}
            placeholder={t("budget.categoryLimits.noLimit")}
            aria-label={t("budget.categoryLimits.inputLabel", { category: meta.label, currency })}
            className="num h-8 w-28 text-right text-sm"
          />
        ) : tripId ? (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-accent hover:bg-accent/10" aria-label={limit ? t("budget.categoryLimits.changeNamed", { category: meta.label }) : t("budget.categoryLimits.setNamed", { category: meta.label })}>
            {limit ? (
              <>
                <span className="num">{formatMoney(limit, currency)}</span> <Pencil className="size-3" />
              </>
            ) : (
              t("budget.categoryLimits.setLimit")
            )}
          </button>
        ) : limit ? (
          <span className="num text-xs text-muted">{formatMoney(limit, currency)}</span>
        ) : null}
      </div>
      {limit > 0 ? (
        <>
          <CapBar spent={row.actual} planned={row.planned} cap={limit} />
          <p className={cn("num text-xs", over > 0 ? "font-medium text-danger" : "text-muted")}>
            {tr("budget.capsCard.capLine", { spent: formatMoney(row.actual, currency), planned: formatMoney(row.planned, currency), cap: formatMoney(limit, currency) })}
            {over > 0 && ` · ${formatMoney(over, currency)} over`}
          </p>
        </>
      ) : (
        <p className="num text-xs text-muted">
          {tr("budget.limits.spentPlanned", { spent: formatMoney(row.actual, currency), planned: formatMoney(row.planned, currency) })}
        </p>
      )}
    </li>
  );
}
