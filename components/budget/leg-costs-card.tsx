"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { AlertTriangle, Check, Loader2, Route } from "lucide-react";
import { toast } from "sonner";
import { createExpense } from "@/actions/expenses";
import { fmtDate, todayIso } from "@/lib/dates";
import { unpricedLegs, unpricedWarning, type LegCost } from "@/lib/leg-costs";
import { transportMeta } from "@/lib/transport";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

function AmountInput({ leg, tripId, tripCountryId, baseCurrency, fallbackDate }: { leg: LegCost; tripId: string; tripCountryId: string; baseCurrency: string; fallbackDate: string | null }) {
  const t = useTranslations();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(value.replace(",", "."));
    if (!(amount > 0)) return void toast.error(t("validation.amountRequired"));
    start(async () => {
      const res = await createExpense({
        trip_id: tripId,
        trip_country_id: tripCountryId,
        city_id: null,
        date: leg.date ?? fallbackDate ?? todayIso(),
        title: leg.label,
        category: "flights",
        kind: "planned",
        amount,
        currency: baseCurrency,
        fx_rate: 1,
        payment_method: "card",
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("countries.budgetTab.estimateAdded"));
      setValue("");
    });
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <Input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder={baseCurrency} aria-label={t("countries.budgetTab.legCostLabel", { leg: leg.label })} className="h-9 w-24" />
      <Button type="submit" size="sm" variant="secondary" disabled={pending} aria-label={t("budget.expenseForm.saveEstimate")} className="w-9 px-0">
        {pending ? <Loader2 className="animate-spin" /> : <Check />}
      </Button>
    </form>
  );
}

/** "Getting here & back": the legs into and out of a country, with what each costs or a field to say so. */
export function LegCostsCard({ legs, money, tripId, tripCountryId, baseCurrency, fallbackDate }: { legs: LegCost[]; money: (n: number) => string; tripId: string; tripCountryId: string; baseCurrency: string; fallbackDate: string | null }) {
  const t = useTranslations();
  if (!legs.length) return null;
  const warning = unpricedWarning(unpricedLegs(legs));
  return (
    <section className="card p-4" aria-label={t("budget.legCostsCard.gettingHereBack")}>
      <div className="flex items-center gap-2">
        <Route className="size-4 text-accent" />
        <h3 className="font-semibold">{t("countries.budgetTab.gettingHereBack")}</h3>
      </div>
      {warning && (
        <p role="status" className="mt-2 flex items-start gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b57a14] dark:text-planned" /> {warning}
        </p>
      )}
      <ul className="mt-2 flex flex-col divide-y divide-border">
        {legs.map((l) => {
          const Icon = transportMeta(l.mode).icon;
          return (
            <li key={l.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex min-w-0 items-center gap-2 text-sm">
                <Icon className="size-4 shrink-0 text-muted" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{l.label}</span>
                  <span className="text-xs text-muted">
                    {l.isReturn ? t("countries.budgetTab.wayHome") : l.fromHome ? t("countries.budgetTab.wayOut") : t("countries.budgetTab.wayIn")}
                    {l.date ? ` · ${fmtDate(l.date)}` : ""}
                    {l.source === "booking" ? ` · ${tr("budget.legCosts.fromBooking")}` : l.source === "leg" ? ` · ${tr("budget.legCosts.fromLeg")}` : ""}
                  </span>
                </span>
              </span>
              {l.amount != null ? (
                <span className="num text-sm font-medium">{money(l.amount)}</span>
              ) : (
                <span className="flex items-center gap-2">
                  <span className="text-xs text-muted">{t("countries.budgetTab.noEstimateYet")}</span>
                  <AmountInput leg={l} tripId={tripId} tripCountryId={tripCountryId} baseCurrency={baseCurrency} fallbackDate={fallbackDate} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
