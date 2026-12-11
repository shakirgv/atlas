"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { categorySlices, defaultCategoryView, type CategoryTotals, type CategoryView, type TripPhase } from "@/lib/budget";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import { CategoryDonut } from "@/components/charts/charts";
import { Segmented } from "@/components/ui/misc";

const VIEW_LABEL: Record<CategoryView, string> = {
  get planned() { return tr("budget.categoryView.planned"); },
  get spent() { return tr("budget.categoryView.spent"); },
  get both() { return tr("budget.categoryView.plannedAndSpent"); },
};

/** By category: planned, spent or both, as a donut with amounts and shares. Planned before the trip, both during, spent after. */
export function CategoryCard({ totals, phase, currency }: { totals: CategoryTotals[]; phase: TripPhase; currency: string }) {
  const t = useTranslations();
  const [view, setView] = useState<CategoryView>(() => defaultCategoryView(phase));
  const slices = categorySlices(totals, view);
  const total = slices.reduce((s, x) => s + x.value, 0);
  return (
    <section className="card flex flex-col gap-3 p-5 lg:col-span-4" aria-label={t("budget.byCategory")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{t("budget.byCategory")}</h2>
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { value: "planned", label: t("budget.planned") },
            { value: "spent", label: t("budget.spent") },
            { value: "both", label: t("budget.categoryView.both") },
          ]}
        />
      </div>
      <CategoryDonut
        data={slices}
        currency={currency}
        height={200}
        empty={view === "spent" ? t("budget.categoryView.nothingSpent") : t("budget.categoryView.noEstimates")}
        center={
          <div>
            <p className="text-xs text-muted">{VIEW_LABEL[view]}</p>
            <p className="num font-display text-lg font-semibold">{formatMoney(total, currency, { compact: total >= 10000 })}</p>
          </div>
        }
      />
      <ul className="flex flex-col gap-1.5">
        {slices.map((d) => (
          <li key={d.category} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-[3px]" style={{ background: EXPENSE_CATEGORY_META[d.category].color }} />
            <span className="flex-1 text-ink/80">{EXPENSE_CATEGORY_META[d.category].label}</span>
            <span className="num text-xs text-muted">{Math.round(d.share)}%</span>
            <span className="num w-24 text-right font-medium">{formatMoney(d.value, currency, { compact: d.value >= 100000 })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
