import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BudgetPreview } from "./budget-preview";

export const metadata: Metadata = { title: "Preview: budget" };

/** Development-only: the Budget page on Russia Winter 2027 or World Tour 2037 (?trip=world), on any day (?today=2027-01-12). */
export default async function BudgetPreviewPage({ searchParams }: { searchParams: Promise<{ trip?: string; today?: string; migrated?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { trip, today, migrated } = await searchParams;
  return <BudgetPreview trip={trip === "world" ? "world" : "russia"} today={today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10)} migrated={migrated !== "no"} />;
}
