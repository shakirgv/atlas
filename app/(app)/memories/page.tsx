import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { MemoriesSection } from "@/components/sections/memories-section";

export const metadata: Metadata = { get title() { return tr("common.memories"); } };

export default async function MemoriesPage({ searchParams }: PageProps<"/memories">) {
  const sp = await searchParams;
  const ctx = await getScope();
  return <MemoriesSection {...ctx} tripIds={ctx.scope.tripIds} query={sp} tab={sp.tab} allTrips />;
}
