import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { todayIso } from "@/lib/dates";
import { PageHeader } from "@/components/common/page-header";
import { EventsSection } from "@/components/events/events-section";

export const metadata: Metadata = { title: "Events" };

/** "Find events with AI" runs a web search, which can take most of a minute. */
export const maxDuration = 60;

export default async function EventsPage() {
  const { supabase, scope } = await getScope();
  const today = todayIso();
  // The trip picked in the header: only its countries' events. "All trips": every trip still ahead or under way
  // (past trips keep their events on their own Events tab).
  const trip = scope.isAll ? null : scope.activeTrip;
  const tripIds = trip ? [trip.id] : scope.trips.filter((t) => !t.is_sample && !t.archived_at && (!t.end_date || t.end_date >= today)).map((t) => t.id);
  return (
    <>
      <PageHeader title="Events" description={trip ? `Public holidays, festivals, concerts and markets during ${trip.title}.` : "Public holidays, festivals, concerts and markets during your trips."} />
      <EventsSection supabase={supabase} userId={scope.userId} tripIds={tripIds} tripId={trip?.id} />
    </>
  );
}
