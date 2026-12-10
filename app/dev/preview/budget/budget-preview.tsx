"use client";
import { BudgetView } from "@/components/budget/budget-view";
import { WorkspaceProvider, type Workspace } from "@/components/shell/workspace";
import { ConfirmProvider } from "@/components/ui/confirm";
import { TooltipProvider } from "@/components/ui/tooltip";
import { placesOf, summarizeBudget } from "@/lib/budget";
import type { CashData } from "@/lib/cash";
import type { FxRates } from "@/lib/money";
import { RUSSIA_CITIES, RUSSIA_COUNTRIES, RUSSIA_EXPENSES, RUSSIA_HOME, RUSSIA_TRIP, WORLD_COUNTRIES, WORLD_EXPENSES, WORLD_TRIP } from "./fixtures";

const WORKSPACE: Workspace = {
  userId: "u",
  email: null,
  settings: null,
  baseCurrency: "AZN",
  displayName: "",
  trips: [],
  activeTripId: "t",
  isAll: false,
  countries: [],
  cities: [],
  vault: { hasPin: false, unlocked: false, pinLength: null, lockedUntil: null },
  sharingEnabled: false,
};

const RATES: FxRates = { base: "AZN", rates: { RUB: 55, USD: 0.588, EUR: 0.54, GBP: 0.46 }, updatedAt: null, stale: false };

const CASH: CashData = { wallets: [], cashOnHand: 0, unconverted: [], feesPaid: 0, fit: { main: [], other: [], missing: ["RUB", "USD", "EUR"], local: [] }, tripId: null };

/** Development-only: the Budget page on Russia Winter 2027 (one country) or World Tour 2037 (40 countries). `today` moves the clock. */
export function BudgetPreview({ trip, today, migrated }: { trip: "russia" | "world"; today: string; migrated: boolean }) {
  const russia = trip === "russia";
  const expenses = russia ? RUSSIA_EXPENSES : WORLD_EXPENSES;
  const countries = russia ? RUSSIA_COUNTRIES : WORLD_COUNTRIES;
  const cities = russia ? RUSSIA_CITIES : [];
  const t = russia ? RUSSIA_TRIP : WORLD_TRIP;
  const ctx = { places: placesOf(cities, countries, RUSSIA_HOME) };
  const summary = summarizeBudget(expenses, [t], countries, { ctx, today });
  return (
    <WorkspaceProvider value={{ ...WORKSPACE, trips: [{ id: t.id, title: t.title, status: "planned", start_date: t.start_date, end_date: t.end_date, is_sample: false }], openQuickAdd: () => {}, openPalette: () => {} }}>
      <TooltipProvider>
        <ConfirmProvider>
          <main className="mx-auto w-full max-w-[1280px] p-4 md:p-8">
            <BudgetView
              expenses={expenses}
              summary={summary}
              scopeCtx={ctx}
              countries={countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag, trip_id: c.trip_id, country_code: c.country_code }))}
              cities={cities}
              trips={[{ id: t.id, title: t.title }]}
              trip={{ id: t.id, transitCap: 0, categoryLimits: russia ? { food: 600, activities: 500 } : {} }}
              bookings={[]}
              baseCurrency="AZN"
              cash={CASH}
              currencies={russia ? { local: ["RUB"], bring: ["USD", "EUR"], noCard: { "ru-1": "RUB" } } : { local: [], bring: [], noCard: {} }}
              exchangeMargin={3}
              rates={RATES}
              receipts={{}}
              allTrips={[{ id: t.id, title: t.title }]}
              defaultTripId={t.id}
              initialTab="overview"
              today={today}
              migrated={migrated}
              tidy={migrated && russia ? { tripId: t.id, count: 3, transit: 2, links: 0, perDay: 1, flags: 0 } : null}
            />
          </main>
        </ConfirmProvider>
      </TooltipProvider>
    </WorkspaceProvider>
  );
}
