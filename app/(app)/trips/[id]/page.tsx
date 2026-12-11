import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { loadTripPage } from "@/lib/server/trip-page-data";
import { tripTab, type TripTab } from "@/lib/trip-tabs";
import { flightLegs } from "@/lib/jetlag-legs";
import { zonesOf } from "@/lib/booking-place";
import { placeContext } from "@/lib/server/booking-context";
import { normalizeSleep } from "@/lib/jetlag-plan";
import { readPrefs } from "@/lib/prefs";
import { PageTransition } from "@/components/common/motion";
import { BookingsSection } from "@/components/sections/bookings-section";
import { BudgetSection } from "@/components/sections/budget-section";
import { DocumentsSection } from "@/components/sections/documents-section";
import { ItinerarySection } from "@/components/sections/itinerary-section";
import { MemoriesSection } from "@/components/sections/memories-section";
import { PackingSection } from "@/components/sections/packing-section";
import { MiniRouteMap } from "@/components/trips/mini-route-map";
import { TripHero } from "@/components/trips/trip-hero";
import { TripOverview } from "@/components/trips/trip-overview";
import { TripScope } from "@/components/trips/trip-scope";
import { TripTabs } from "@/components/trips/trip-tabs";
import { InspirationStrip } from "@/components/inspiration/inspiration-strip";
import { loadInspiration } from "@/lib/server/inspiration";
import { EventsSection } from "@/components/events/events-section";
import { HolidayStrip } from "@/components/events/holiday-strip";
import { loadEvents, syncTripHolidays } from "@/lib/server/events";

export const metadata: Metadata = { get title() { return tr("common.trip"); } };

type Query = Awaited<PageProps<"/trips/[id]">["searchParams"]>;

function Section({ tab, ctx, tripId, query }: { tab: Exclude<TripTab, "overview">; ctx: Awaited<ReturnType<typeof getScope>>; tripId: string; query: Query }) {
  const props = { ...ctx, tripIds: [tripId] };
  switch (tab) {
    case "itinerary":
      return <ItinerarySection {...props} showTripName={false} country={query.country} day={query.day} />;
    case "bookings":
      return <BookingsSection {...props} />;
    case "events":
      return <EventsSection supabase={ctx.supabase} userId={ctx.scope.userId} tripIds={[tripId]} tripId={tripId} initialDate={typeof query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : null} />;
    case "budget":
      return <BudgetSection {...props} tripId={tripId} tab={query.view} />;
    case "packing":
      return <PackingSection {...ctx} tripId={tripId} />;
    case "documents":
      return <DocumentsSection {...props} showTrip={false} openId={query.open} tab={query.view} />;
    case "memories":
      return <MemoriesSection {...props} query={query} tab={query.view} />;
  }
}

/** "Enrich this trip" in the trip menu runs one enrichment batch (up to ~2 minutes). */
export const maxDuration = 120;

/** The trip's flights as jet lag legs (zones from the airports and cities when not saved), and the flights that can't be planned yet. */
function jetlagInput(g: Awaited<ReturnType<typeof loadTripPage>>["g"], settings: Parameters<typeof placeContext>[0]["settings"]) {
  const ctx = placeContext({ countries: g.countries, cities: g.cities, days: g.days, settings });
  const zones = new Map(g.bookings.map((b) => [b.id, zonesOf(b, ctx)]));
  const legs = flightLegs(g.bookings, (b) => zones.get(b.id) ?? null, (code) => ctx.airport(code)?.city ?? null);
  const planned = new Set(legs.map((l) => l.id));
  const missing = g.bookings.filter((b) => b.type === "flight" && b.status !== "cancelled" && !planned.has(b.id)).map((b) => b.title);
  return { legs, missing };
}

async function overviewHolidays(supabase: Awaited<ReturnType<typeof getScope>>["supabase"], userId: string, tripId: string) {
  try {
    const sync = await syncTripHolidays(supabase, userId, tripId);
    const { events, missing } = await loadEvents(supabase, { tripIds: [tripId] });
    return missing ? null : { events: events.filter((e) => e.category === "holiday"), unsupported: sync.unsupported };
  } catch {
    return null;
  }
}

export default async function TripPage({ params, searchParams }: PageProps<"/trips/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const ctx = await getScope();
  const { supabase, scope } = ctx;
  const trip = scope.trips.find((t) => t.id === id);
  if (!trip) notFound();
  const tab = tripTab(query.tab);
  const [{ g, head, overview }, insp, holidays] = await Promise.all([
    loadTripPage(supabase, scope, trip, tab === "overview"),
    tab === "overview" ? loadInspiration(supabase, { tripId: id }).catch(() => null) : null,
    // Before 031_inspiration_events.sql (or when Nager.Date can't be reached) the holidays just stay hidden.
    tab === "overview" ? overviewHolidays(supabase, scope.userId, id) : null,
  ]);

  return (
    <TripScope
      tripId={id}
      countries={g.countries.map((c) => ({ id: c.id, trip_id: c.trip_id, country_code: c.code, name: c.name, flag: c.flag, order_index: c.order_index, arrive_date: c.arrive_date, depart_date: c.depart_date, status: c.status }))}
      cities={g.cities.map((c) => ({ id: c.id, trip_country_id: c.trip_country_id, name: c.name, lat: c.lat, lng: c.lng, country_code: c.country_code }))}
    >
      <PageTransition className="flex flex-col gap-6">
        <TripHero
          trip={trip}
          coverUrl={head.coverUrl}
          attribution={head.attribution}
          prep={head.prep}
          caption={head.caption}
          map={head.mapPoints.length ? <MiniRouteMap points={head.mapPoints} wholeWorld={head.big} /> : null}
          isActive={scope.activeTrip?.id === id}
        />
        <TripTabs tripId={id} active={tab} />
        {overview ? (
          <>
          <TripOverview trip={trip} route={overview.route} countries={g.countries} climateStops={overview.climateStops} data={overview.data} jetlag={{ ...jetlagInput(g, scope.settings), sleep: normalizeSleep(readPrefs(scope.settings?.prefs).sleep), dayDates: g.days.flatMap((d) => (d.date ? [d.date] : [])) }} />
          {holidays ? <HolidayStrip tripId={id} holidays={holidays.events} unsupported={holidays.unsupported} /> : null}
          {insp && !insp.missing ? <InspirationStrip items={insp.items} suggestions={insp.suggestions} filter={{ trip: id }} /> : null}
          </>
        ) : (
          <div>
            <Section tab={tab as Exclude<TripTab, "overview">} ctx={ctx} tripId={id} query={query} />
          </div>
        )}
      </PageTransition>
    </TripScope>
  );
}
