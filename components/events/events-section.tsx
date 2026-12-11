import { getTranslations } from "next-intl/server";
import { DatabaseZap } from "lucide-react";
import type { ServerSupabase } from "@/lib/supabase/server";
import { hasApiKey, loadAiSettings } from "@/lib/ai/settings";
import type { TimedStop } from "@/lib/events/model";
import { hasTicketmaster, loadEvents, syncTripHolidays } from "@/lib/server/events";
import { loadTripCities, MIGRATION_031 } from "@/lib/server/inspiration";
import { EmptyState } from "@/components/common/empty-state";
import { EventsPanel } from "./events-panel";

type Props = {
  supabase: ServerSupabase;
  userId: string;
  /** Trips whose public holidays are synced and whose events are listed. */
  tripIds: string[];
  /** A city page lists only that city's events (and its country's holidays). */
  cityId?: string;
  /** Set on a trip's Events tab: filters and Add event stay in that trip. */
  tripId?: string;
  initialDate?: string | null;
};

/** Itinerary stops with a time on the given days, for the overlap warning. */
async function timedStops(supabase: ServerSupabase, dates: string[]): Promise<TimedStop[]> {
  if (!dates.length) return [];
  const { data } = await supabase.from("itinerary_items").select("id, title, start_time, end_time, duration_minutes, itinerary_days!inner(date)").in("itinerary_days.date", dates).not("start_time", "is", null).limit(2000);
  type Row = { id: string; title: string; start_time: string | null; end_time: string | null; duration_minutes: number | null; itinerary_days: { date: string | null } };
  return ((data ?? []) as unknown as Row[]).map((r) => ({ id: r.id, title: r.title, date: r.itinerary_days.date, start: r.start_time?.slice(0, 5) ?? null, end: r.end_time?.slice(0, 5) ?? null, durationMinutes: r.duration_minutes }));
}

/** The Events list for /events, a trip's Events tab or a city page: syncs holidays, then loads events and what the panel needs. */
export async function EventsSection({ supabase, userId, tripIds, cityId, tripId, initialDate = null }: Props) {
  const t = await getTranslations();
  // Holidays come from Nager.Date (cached 30 days); a failure leaves the saved ones as they are.
  const syncs = await Promise.all(tripIds.map((id) => syncTripHolidays(supabase, userId, id).catch(() => ({ unsupported: [] as string[], unreachable: true }))));
  const [loaded, cities, ai] = await Promise.all([loadEvents(supabase, { tripIds }), loadTripCities(supabase), loadAiSettings(supabase).catch(() => null)]);
  if (loaded.missing) return <EmptyState icon={DatabaseZap} title={t("errors.sqlStepTitle")} description={MIGRATION_031()} />;
  const trips = new Set(tripIds);
  const scoped = cities.filter((c) => trips.has(c.tripId));
  const cityCountry = cityId ? scoped.find((c) => c.id === cityId)?.countryCode : null;
  // A city shows its own events and its country's holidays that aren't tied to another city.
  const events = cityId ? loaded.events.filter((e) => e.cityId === cityId || (e.category === "holiday" && !e.cityId && e.countryCode === cityCountry)) : loaded.events;
  const unsupported = [...new Set(syncs.flatMap((s) => s.unsupported))].filter((cc) => !cityCountry || cc === cityCountry);
  const goingDates = [...new Set(events.filter((e) => e.status === "going" || e.status === "booked").map((e) => e.startDate))];
  const stops = await timedStops(supabase, goingDates);
  return (
    <EventsPanel
      events={events}
      cities={scoped.map((c) => ({ id: c.id, name: c.name, tripId: c.tripId, tripTitle: c.tripTitle, countryCode: c.countryCode, lat: c.lat, lng: c.lng }))}
      stops={stops}
      scope={{ cityId, tripId }}
      ticketmaster={hasTicketmaster()}
      aiEvents={Boolean(ai && hasApiKey() && ai.features.assistant && ai.features.web_search)}
      unsupported={unsupported}
      initialDate={initialDate}
    />
  );
}
