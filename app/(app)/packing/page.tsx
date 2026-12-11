import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { PackingSection } from "@/components/sections/packing-section";

export const metadata: Metadata = { get title() { return tr("packing.title"); } };

export default async function PackingPage({ searchParams }: PageProps<"/packing">) {
  const sp = await searchParams;
  const ctx = await getScope();
  const { scope } = ctx;
  const requested = scope.trips.find((t) => t.id === sp.trip);
  return <PackingSection {...ctx} tripId={(requested ?? scope.activeTrip ?? scope.trips[0])?.id ?? null} view={typeof sp.view === "string" ? sp.view : undefined} />;
}
