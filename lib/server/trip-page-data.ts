import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { coverAttribution, loadGraph } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { getLiveRates } from "@/lib/fx";
import { HOME_CITY } from "@/lib/next-destination";
import type { HomeStop } from "@/lib/route";
import { climateStopsFor, homeStop, tripRoute } from "@/lib/server/route-data";
import { signPhotoPaths } from "@/lib/storage";
import { tripPageModel } from "@/lib/trip-page";
import { homeOf } from "@/lib/trip-route";
import { tripCoverPath } from "@/lib/trip-view";
import type { Settings, Trip } from "@/lib/types";

/** Home as the first stop of the route: from Settings, or Baku. */
export function routeHome(settings: Settings | null): HomeStop {
  const saved = homeStop(settings);
  const home = homeOf(settings);
  return { key: "home", kind: "home", name: home.name, lat: home.lat, lng: home.lng, tz: saved?.tz ?? HOME_CITY.tz };
}

type Scope = { trips: Trip[]; settings: Settings | null; baseCurrency: string };

/** Everything the trip page needs above the tabs, and the overview's data when that tab is open. */
export async function loadTripPage(supabase: ServerSupabase, scope: Scope, trip: Trip, overview: boolean) {
  const g = await loadGraph(supabase, scope.trips, [trip.id], {
    days: true,
    expenses: true,
    documents: true,
    bookings: true,
    packing: true,
    entries: true,
    places: overview,
    memories: overview ? { limit: 3 } : false,
    covers: overview ? "countries" : "none",
  });
  const { stops } = tripRoute(trip.id, g.countries, g.cities, scope.settings);
  const coverPath = tripCoverPath(trip, g.countries, g.cities);
  const [urls, attribution, rates] = await Promise.all([
    signPhotoPaths(supabase, [coverPath]),
    coverAttribution(supabase, coverPath),
    overview ? getLiveRates(scope.baseCurrency) : null,
  ]);
  const model = tripPageModel({ trip, g, stops, home: routeHome(scope.settings), today: todayIso(), baseCurrency: scope.baseCurrency, rates });
  return {
    g,
    head: { ...model.head, coverUrl: coverPath ? (urls[coverPath] ?? null) : null, attribution },
    overview: overview
      ? {
          route: model.route,
          data: model.data,
          // A long route shows no weather chips, so nothing is sent for them.
          climateStops: model.head.big ? {} : Object.fromEntries(g.countries.map((c) => [c.id, climateStopsFor(stops, c.id)])),
        }
      : null,
  };
}
