import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadTripList } from "@/lib/server/trip-list-data";
import { TripsView } from "@/components/trips/trips-view";

export const metadata: Metadata = { get title() { return tr("trips.pageTitle"); } };

/** "Enrich this trip" in the trip menu runs one enrichment batch (up to ~2 minutes). */
export const maxDuration = 120;

export default async function TripsPage() {
  const { supabase, scope } = await getScope();
  const trips = await loadTripList(supabase, scope.trips, scope.settings);
  return <TripsView trips={trips} baseCurrency={scope.baseCurrency} />;
}
