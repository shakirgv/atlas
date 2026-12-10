import { PackingView, PackingEmpty } from "@/components/packing/packing-view";
import { MigrationNotice } from "@/components/common/migration-notice";
import { loadPackingData } from "@/lib/server/packing-data";
import type { SectionContext } from "./bookings-section";

export async function PackingSection({ supabase, scope, tripId, view }: Omit<SectionContext, "tripIds"> & { tripId: string | null; view?: string }) {
  const trip = scope.trips.find((t) => t.id === tripId) ?? null;
  if (!trip) return <PackingEmpty />;
  const probe = await supabase.from("packing_items").select("id").limit(1);
  // 002_extras.sql makes the packing tables; without them there is nothing to show.
  if (probe.error) return <MigrationNotice />;
  const data = await loadPackingData(supabase, scope, trip.id);
  if (!data) return <PackingEmpty />;
  const initialView = view === "shopping" || view === "return" || view === "list" ? view : undefined;
  return <PackingView key={trip.id} data={data} initialView={initialView} />;
}
