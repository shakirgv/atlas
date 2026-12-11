import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { ItinerarySection } from "@/components/sections/itinerary-section";

export const metadata: Metadata = { get title() { return tr("common.itinerary"); } };

export default async function ItineraryPage({ searchParams }: PageProps<"/itinerary">) {
  const sp = await searchParams;
  const ctx = await getScope();
  return <ItinerarySection {...ctx} tripIds={ctx.scope.tripIds} showTripName={ctx.scope.isAll} country={sp.country} day={sp.day} />;
}
