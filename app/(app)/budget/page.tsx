import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { BudgetSection } from "@/components/sections/budget-section";

export const metadata: Metadata = { get title() { return tr("budget.timeline.budgetLine"); } };

export default async function BudgetPage({ searchParams }: PageProps<"/budget">) {
  const sp = await searchParams;
  const ctx = await getScope();
  return <BudgetSection {...ctx} tripIds={ctx.scope.tripIds} tripId={ctx.scope.activeTrip?.id ?? null} tab={sp.tab} />;
}
