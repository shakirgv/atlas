import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPlanView } from "@/components/share/plan-view";
import { AppShell } from "@/components/shell/app-shell";
import type { Workspace } from "@/components/shell/workspace";
import { MiniRouteMap } from "@/components/trips/mini-route-map";
import { TripHero } from "@/components/trips/trip-hero";
import { TripOverview } from "@/components/trips/trip-overview";
import { TripPrint } from "@/components/trips/trip-print";
import { TripScope } from "@/components/trips/trip-scope";
import { TripTabs } from "@/components/trips/trip-tabs";
import { TripsView } from "@/components/trips/trips-view";
import { todayIso } from "@/lib/dates";
import { climateStopsFor, tripRoute } from "@/lib/server/route-data";
import { routeHome } from "@/lib/server/trip-page-data";
import { buildPlanView } from "@/lib/share-plan";
import { listItems } from "@/lib/trip-list";
import { tripPageModel } from "@/lib/trip-page";
import { homeOf } from "@/lib/trip-route";
import { countryOptions, graphFor, SMALL, WORLD } from "./fixtures";

export const metadata: Metadata = { title: "Preview: trips" };

/** Development-only: the Trips screens on fixtures. ?screen=list|trip|share|print, ?trip=small|world. */
export default async function TripsPreviewPage({ searchParams }: { searchParams: Promise<{ screen?: string; trip?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { screen = "list", trip: which } = await searchParams;
  const trip = which === "world" ? WORLD : SMALL;
  const g = graphFor(trip);

  if (screen === "share") {
    const view = buildPlanView({ trip, countries: g.countries, cities: g.cities, days: g.days, items: g.items, secrets: g.bookings.map((b) => b.confirmation_no) });
    return <PublicPlanView view={view} coverSrc={null} attribution={null} />;
  }

  const workspace: Workspace = {
    userId: "u",
    email: null,
    settings: { user_id: "u", display_name: "Preview", base_currency: "AZN", theme: "system", home_city: "Baku", home_lat: 40.4, home_lng: 49.87, home_timezone: "Asia/Baku", passport_country: "AZ", lock_timeout_minutes: 5, created_at: "2026-01-01" },
    baseCurrency: "AZN",
    displayName: "Preview",
    trips: [SMALL, WORLD].map((t) => ({ id: t.id, title: t.title, status: t.status, start_date: t.start_date, end_date: t.end_date, is_sample: false })),
    activeTripId: trip.id,
    isAll: false,
    countries: countryOptions(g),
    cities: [],
    vault: { hasPin: false, unlocked: false, pinLength: null, lockedUntil: null },
    sharingEnabled: false,
  };

  let body: React.ReactNode;
  if (screen === "list") {
    const graphs = [g, graphFor(WORLD)];
    const done = { ...SMALL, id: "done", title: "Georgia weekend", status: "completed", start_date: "2026-05-01", end_date: "2026-05-03" };
    const { items } = listItems(
      {
        trips: [SMALL, WORLD, done, { ...done, id: "dream", title: "Japan some day", status: "dreaming", start_date: null, end_date: null }],
        countries: graphs.flatMap((x) => x.countries),
        cities: graphs.flatMap((x) => x.cities),
        days: graphs.flatMap((x) => x.days),
        items: graphs.flatMap((x) => x.items),
        expenses: graphs.flatMap((x) => x.expenses),
        bookings: graphs.flatMap((x) => x.bookings),
        packing: graphs.flatMap((x) => x.packing),
        documents: [],
      },
      todayIso(),
      homeOf(null),
    );
    body = <TripsView trips={items} baseCurrency="AZN" />;
  } else if (screen === "print") {
    body = <TripPrint trip={trip} coverUrl={null} attribution={null} countries={g.countries} cities={g.cities} days={g.days} items={g.items} bookings={g.bookings.map((b) => ({ ...b, cost: null }))} money={null} />;
  } else {
    const { stops } = tripRoute(trip.id, g.countries, g.cities, null);
    const { route, head, data } = tripPageModel({ trip, g, stops, home: routeHome(null), today: todayIso(), baseCurrency: "AZN", rates: { RUB: 47.5 } });
    body = (
      <TripScope tripId={trip.id} countries={countryOptions(g)} cities={[]}>
        <div className="flex flex-col gap-6">
          <TripHero trip={trip} coverUrl={null} attribution={null} prep={head.prep} caption={head.caption} map={head.mapPoints.length ? <MiniRouteMap points={head.mapPoints} wholeWorld={head.big} /> : null} isActive />
          <TripTabs tripId={trip.id} active="overview" />
          <TripOverview trip={trip} route={route} countries={g.countries} climateStops={head.big ? {} : Object.fromEntries(g.countries.map((c) => [c.id, climateStopsFor(stops, c.id)]))} data={data} />
        </div>
      </TripScope>
    );
  }

  return (
    <AppShell sidebarCollapsed={false} workspace={workspace}>
      {body}
    </AppShell>
  );
}
