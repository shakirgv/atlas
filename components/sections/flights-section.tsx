import type { SectionContext } from "@/components/sections/bookings-section";
import { loadFlights } from "@/lib/server/flights";
import { FlightsView } from "@/components/bookings/flights-view";

/**
 * Bookings → Flights. `now` (an ISO time in the link, e.g. ?tab=flights&now=2027-02-15T12:00Z) shows the
 * statuses as of that moment, to check "completed after arrival" without waiting; nothing is saved with it.
 */
export async function FlightsSection({ supabase, scope, tabs, now }: SectionContext & { tabs: React.ReactNode; now?: string }) {
  const at = now && !Number.isNaN(Date.parse(now)) ? new Date(now) : null;
  const { missing, rows } = await loadFlights(supabase);
  return (
    <FlightsView
      rows={rows}
      now={(at ?? new Date()).toISOString()}
      simulated={Boolean(at)}
      trips={scope.trips.filter((t) => !t.is_sample).map((t) => ({ id: t.id, title: t.title }))}
      missing={missing}
      tabs={tabs}
    />
  );
}
