import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { BudgetSection } from "@/components/sections/budget-section";

export const metadata: Metadata = { title: "Budget" };

export default async function BudgetPage({ searchParams }: PageProps<"/budget">) {
  const sp = await searchParams;
  const ctx = await getScope();
  return <BudgetSection {...ctx} tripIds={ctx.scope.tripIds} tripId={ctx.scope.activeTrip?.id ?? null} tab={sp.tab} />;
}
