"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { AlertTriangle, Banknote, ChartPie, DatabaseZap, Plus, Sparkles, Wallet } from "lucide-react";
import { BEFORE_TRIP, categoryLimitRows, todayAllowance, type BudgetSummary, type CategoryLimits, type ScopeContext } from "@/lib/budget";
import type { CashData, TripCurrencies } from "@/lib/cash";
import { fmtShort } from "@/lib/dates";
import type { FxRates } from "@/lib/money";

import type { Booking, Expense, PhotoView } from "@/lib/types";
import { CashTab } from "@/components/cash/cash-tab";
import { BudgetTimeline } from "@/components/charts/charts";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { useSectionParam } from "@/components/common/embedded";
import { PageTransition } from "@/components/common/motion";
import { ExpenseSheet } from "@/components/forms/expense-sheet";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/shell/workspace";
import { CategoryCard } from "./category-card";
import { MarkPaidDialog } from "./mark-paid-dialog";
import { CategoryLimitsCard } from "./category-limits";
import { TodayCard } from "./today-card";
import { TidyDialog } from "./tidy-dialog";
import type { TidyItem } from "@/lib/budget-tidy";
import { CountryCaps } from "./country-caps";
import { CountryChart } from "./country-chart";
import { ExpenseTable } from "./expense-table";
import { KpiCards, WarningChips } from "./kpi-cards";

export type BudgetCountryOpt = { id: string; name: string; flag: string; trip_id: string; country_code?: string };
export type BudgetCityOpt = { id: string; name: string; trip_country_id: string; arrive_date?: string | null; depart_date?: string | null };
export type TidyOffer = { tripId: string; count: number; transit: number; links: number; perDay: number; flags: number; items: TidyItem[] };

function TidyBanner({ tidy, currency }: { tidy: TidyOffer; currency: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const parts = [
    tidy.transit ? `move ${tr("units.crossBorderCosts", { count: tidy.transit })} to Getting there & back` : null,
    tidy.links ? `link ${tr("units.expenses", { count: tidy.links })} to ${tidy.links === 1 ? "its booking" : "their bookings"}` : null,
    tidy.perDay ? `turn ${tr("units.estimates", { count: tidy.perDay })} into per-day ones` : null,
    tidy.flags ? `flag ${tr("units.estimates", { count: tidy.flags })} to check` : null,
  ].filter(Boolean);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl bg-accent-soft px-3 py-2.5 text-sm">
      <Sparkles className="size-4 shrink-0 text-accent" />
      <span className="min-w-0 flex-1">Atlas can tidy up this budget: {parts.join(", ")}. Totals stay the same.</span>
      <Button size="sm" onClick={() => setOpen(true)}>
        {t("budget.budgetView.reviewChanges")}
      </Button>
      {open && <TidyDialog tripId={tidy.tripId} items={tidy.items} currency={currency} onOpenChange={setOpen} />}
    </div>
  );
}

export function BudgetView({
  expenses,
  summary: s,
  scopeCtx,
  countries,
  cities,
  trip,
  bookings,
  baseCurrency,
  receipts,
  cash,
  currencies,
  exchangeMargin,
  rates,
  allTrips,
  defaultTripId,
  initialTab,
  today,
  migrated,
  tidy,
  legWarning = null,
  unpricedLegs = [],
}: {
  expenses: Expense[];
  summary: BudgetSummary;
  scopeCtx: ScopeContext;
  countries: BudgetCountryOpt[];
  cities: BudgetCityOpt[];
  trips: { id: string; title: string }[];
  /** Set when one trip is in view: what its budget settings can be edited on. */
  trip: { id: string; transitCap: number; categoryLimits: CategoryLimits } | null;
  bookings: Booking[];
  baseCurrency: string;
  receipts: Record<string, PhotoView[]>;
  cash: CashData;
  currencies: TripCurrencies;
  exchangeMargin: number;
  rates: FxRates | null;
  allTrips: { id: string; title: string }[];
  defaultTripId: string | null;
  initialTab: "overview" | "cash";
  today: string;
  /** False until 024_budget.sql has run. */
  migrated: boolean;
  tidy: TidyOffer | null;
  /** Set when legs into a country or home have no cost yet. */
  legWarning?: string | null;
  unpricedLegs?: string[];
}) {
  const t = useTranslations();
  const ws = useWorkspace();
  const tabParam = useSectionParam();
  const [editing, setEditing] = useState<Expense | null>(null);
  const [paying, setPaying] = useState<Expense | null>(null);
  const [spendFrom, setSpendFrom] = useState<{ id: string; currency: string } | null>(null);
  const changeTab = (v: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(tabParam, v);
    window.history.replaceState(null, "", url);
  };
  const todayInfo = useMemo(() => (trip ? todayAllowance(expenses, s.totalBudget, s.span, today) : null), [trip, expenses, s.totalBudget, s.span, today]);
  const todayItems = useMemo(() => expenses.filter((e) => e.kind === "actual" && e.date === today && !(e as { cancelled_at?: string | null }).cancelled_at), [expenses, today]);
  const limits = useMemo(() => categoryLimitRows(s.byCategory, trip?.categoryLimits ?? {}), [s.byCategory, trip?.categoryLimits]);
  const timeline = useMemo(() => s.timeline.map((p) => ({ ...p, label: p.date === BEFORE_TRIP ? t("budget.timeline.beforeTrip") : fmtShort(p.date) })), [s.timeline]);

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("nav.groupTrack")}
        title={t("budget.timeline.budgetLine")}
        description={t("budget.subtitle", { currency: baseCurrency })}
        actions={
          <Button onClick={() => ws.openQuickAdd("expense")}>
            <Plus /> {t("common.addExpense")}
          </Button>
        }
      />
      <Tabs defaultValue={initialTab} onValueChange={changeTab}>
        <TabsList aria-label={t("budget.sections")}>
          <TabsTrigger value="overview">
            <ChartPie /> {t("common.overview")}
          </TabsTrigger>
          <TabsTrigger value="cash">
            <Banknote /> {t("budget.cash")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="cash">
          <CashTab
            cash={cash}
            baseCurrency={baseCurrency}
            trips={allTrips}
            defaultTripId={defaultTripId}
            onSpend={(w) => setSpendFrom({ id: w.id, currency: w.currency })}
            expenses={expenses}
            currencies={currencies}
            exchangeMargin={exchangeMargin}
            rates={rates}
            span={s.span}
            today={today}
          />
        </TabsContent>
        <TabsContent value="overview" className="flex flex-col gap-6">
          {!migrated && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
              <DatabaseZap className="mt-0.5 size-4 shrink-0 text-muted" />
              <span>
                The new budget fields need one more SQL step: run <code className="text-xs">supabase/migrations/024_budget.sql</code> in the Supabase SQL editor. Until then the numbers work, but scopes, per-day estimates, caps for Getting there & back and category limits can&apos;t be saved.
              </span>
            </p>
          )}
          {tidy && <TidyBanner tidy={tidy} currency={baseCurrency} />}
          {legWarning && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b57a14] dark:text-planned" />
              <span>
                {legWarning} <span className="text-muted">{unpricedLegs.join(", ")}. Add a cost on the country&apos;s Budget tab.</span>
              </span>
            </p>
          )}
          {!expenses.length && !s.totalBudget ? (
            <EmptyState
              icon={Wallet}
              title={t("budget.emptyTitle")}
              description={t("budget.emptyDescription")}
              action={
                <Button onClick={() => ws.openQuickAdd("expense")}>
                  <Plus /> {t("budget.emptyAction")}
                </Button>
              }
            />
          ) : (
            <>
              <WarningChips summary={s} limits={limits} currency={baseCurrency} />
              {todayInfo && <TodayCard today={todayInfo} items={todayItems} currency={baseCurrency} tripId={trip?.id ?? null} />}
              <KpiCards summary={s} currency={baseCurrency} />

              <div className="grid gap-4 lg:grid-cols-12">
                <CategoryCard totals={s.byCategory} phase={s.span.phase} currency={baseCurrency} />
                <section className="card p-5 lg:col-span-8" aria-label={t("budget.plannedVsSpent")}>
                  <h2 className="mb-3 text-xl font-semibold">{t("budget.plannedVsSpent")}</h2>
                  <CountryChart scopes={s.scopes} expenses={expenses} cities={cities} ctx={scopeCtx} currency={baseCurrency} />
                </section>
                <section className="card p-5 lg:col-span-8" aria-label={t("budget.overTime")}>
                  <h2 className="mb-3 text-xl font-semibold">{t("budget.overTime")}</h2>
                  <BudgetTimeline data={timeline} currency={baseCurrency} budget={s.totalBudget || undefined} today={s.span.phase === "during" ? today : null} showPace={s.span.phase === "during"} height={320} />
                </section>
                <section className="card p-5 lg:col-span-4" aria-label={t("budget.totalCap")}>
                  <h2 className="mb-3 text-xl font-semibold">{t("budget.totalCap")}</h2>
                  <CountryCaps scopes={s.scopes} caps={s.caps} totalBudget={s.totalBudget} currency={baseCurrency} tripId={migrated ? trip?.id : null} transitCap={trip?.transitCap ?? 0} />
                </section>
                <CategoryLimitsCard totals={s.byCategory} limits={trip?.categoryLimits ?? {}} currency={baseCurrency} tripId={migrated ? (trip?.id ?? null) : null} />
              </div>

              <ExpenseTable
                expenses={expenses}
                countries={countries}
                cities={cities}
                base={baseCurrency}
                receipts={receipts}
                userId={ws.userId}
                onEdit={setEditing}
                onMarkPaid={setPaying}
                scopeCtx={scopeCtx}
                bookings={bookings}
              />
            </>
          )}
        </TabsContent>
      </Tabs>
      {editing && <ExpenseSheet open onOpenChange={(o) => !o && setEditing(null)} expense={editing} receiptCount={receipts[editing.id]?.length ?? 0} />}
      {paying && <MarkPaidDialog expense={paying} baseCurrency={baseCurrency} userId={ws.userId} duringTrip={s.span.phase === "during"} today={today} onOpenChange={(o) => !o && setPaying(null)} />}
      {spendFrom && <ExpenseSheet open onOpenChange={(o) => !o && setSpendFrom(null)} cashFrom={spendFrom} />}
    </PageTransition>
  );
}
