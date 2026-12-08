/**
 * The World Map's data per trip, and the views the map builds from it ("This trip" or "All time").
 * Pure and serializable: the server fills it (lib/map-data.ts), the browser switches views without a round trip.
 */
import { countryStates, statusCounts, type MapCountryState, type StatusEntry } from "@/lib/map-status";
import type { TripLeg } from "@/lib/trip-legs";
import type { MapCity, RoutePoint } from "@/components/map/world-map";

export type MapTripCountry = {
  id: string;
  code: string;
  name: string;
  flag: string;
  status: string;
  arrive: string | null;
  depart: string | null;
  transport: string | null;
  cities: number;
};

export type PosterPhoto = { id: string; url: string; thumb: string };

export type MapTrip = {
  id: string;
  title: string;
  status: string;
  dream: boolean;
  start: string | null;
  end: string | null;
  countries: MapTripCountry[];
  /** Home → stops → home, ready to draw. The way back is `ret`, and `ghost` while it isn't booked. */
  route: RoutePoint[];
  cities: MapCity[];
  legs: TripLeg[];
  /** The trip's own photos, for the poster's photo strip. */
  photos?: PosterPhoto[];
};

export type MapScope = "trip" | "all";

/** Every country of the given trips as status entries. */
export function statusEntries(trips: MapTrip[]): StatusEntry[] {
  return trips.flatMap((t) => t.countries.map((c) => ({ tripId: t.id, tripCountryId: c.id, code: c.code, status: c.status, arrive: c.arrive, depart: c.depart })));
}

/** The route as RoutePoints, from a trip's legs: each point carries how it is reached. */
export function routeFromLegs(legs: TripLeg[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  const at = (e: TripLeg["from"]) => e.lat != null && e.lng != null;
  const first = legs[0]?.from;
  if (first && at(first)) out.push({ id: first.home ? "home" : first.key, code: first.countryCode ?? "", lat: first.lat!, lng: first.lng!, name: first.name, home: first.home });
  let lastCountry: string | null = first?.home ? null : (first?.tripCountryId ?? null);
  for (const l of legs) {
    if (!at(l.to)) continue;
    if (l.isReturn) {
      out.push({ id: "home-return", code: "", lat: l.to.lat!, lng: l.to.lng!, name: l.to.name, home: true, ret: true, ghost: !l.booking, mode: l.mode, legKey: l.key });
      continue;
    }
    const minor = lastCountry !== null && l.to.tripCountryId === lastCountry;
    lastCountry = l.to.tripCountryId;
    out.push({ id: l.to.key, code: l.to.countryCode ?? "", lat: l.to.lat!, lng: l.to.lng!, name: l.to.name, mode: l.mode, minor, legKey: l.key });
  }
  return out;
}

/** The trips a view covers: the one trip, or every trip that isn't a dream (dreams too when they're shown). */
export function tripsInView(trips: MapTrip[], scope: MapScope, activeTripId: string | null, showDream: boolean): MapTrip[] {
  if (scope === "trip") {
    const t = trips.find((x) => x.id === activeTripId);
    return t ? [t] : [];
  }
  return trips.filter((t) => !t.dream || showDream);
}

export type MapView = {
  trips: MapTrip[];
  states: Record<string, MapCountryState>;
  routes: RoutePoint[][];
  cities: MapCity[];
  counts: ReturnType<typeof statusCounts>;
  /** Country code → trip country to open on click, for the trips in view. */
  inViewIds: Record<string, string>;
};

/**
 * What the map shows for a scope. Country fills and counts cover the trips in view; in "All time" a dream trip's
 * countries are there as Dream (hidden until the Dream layer is on), and its route stays off the map.
 */
export function mapView(trips: MapTrip[], scope: MapScope, activeTripId: string | null, showDream: boolean): MapView {
  const list = tripsInView(trips, scope, activeTripId, true);
  const shownRoutes = scope === "trip" ? list : list.filter((t) => !t.dream || showDream);
  const dreamTrips = new Set(trips.filter((t) => t.dream).map((t) => t.id));
  const states = countryStates(statusEntries(list), { dreamTrips, tripTitles: new Map(trips.map((t) => [t.id, t.title])), prefer: new Set(activeTripId ? [activeTripId] : []) });
  const inViewIds: Record<string, string> = {};
  for (const t of list) for (const c of t.countries) inViewIds[c.code] ??= c.id;
  return {
    trips: list,
    states,
    routes: shownRoutes.map((t) => t.route).filter((r) => r.length > 1),
    cities: shownRoutes.flatMap((t) => t.cities),
    counts: statusCounts(states),
    inViewIds,
  };
}
