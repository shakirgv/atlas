/**
 * Country status on the maps (World Map, Dashboard, Stats), in one place so every map paints the same.
 * Pure: no DOM, no database, so it runs on the server, in the browser and in tests.
 *
 * A "dream" trip (trip status `dreaming`: someday, not really planned) doesn't make its countries
 * Planned or Wishlist. They get their own status, Dream, which the maps hide unless asked for.
 * A country already visited stays Visited, whichever trip it sits in.
 */
import { isOngoing } from "@/lib/dates";
import type { GeoStatus } from "@/lib/types";

export type MapStatus = GeoStatus | "dream";
export type MapDisplayStatus = MapStatus | "ongoing";
export const MAP_STATUSES = ["visited", "planned", "wishlist", "dream"] as const satisfies readonly MapStatus[];

/** The trip status that marks a dream trip. */
export const DREAM_TRIP_STATUS = "dreaming";
export const isDreamTrip = (trip: { status: string } | null | undefined) => trip?.status === DREAM_TRIP_STATUS;

/** Which status wins when a country sits in several trips: visited > planned > wishlist > dream. */
const RANK: Record<MapStatus, number> = { dream: 1, wishlist: 2, planned: 3, visited: 4 };

export function strongerMapStatus(a: MapStatus | undefined, b: MapStatus): MapStatus {
  if (!a) return b;
  return RANK[b] > RANK[a] ? b : a;
}

/** A stored country status, as the map shows it inside its trip. */
export function mapStatusOf(stored: string, dreamTrip: boolean): MapStatus {
  const s: GeoStatus = stored === "visited" || stored === "wishlist" ? stored : "planned";
  if (dreamTrip && s !== "visited") return "dream";
  return s;
}

/** One country of one trip, as the map needs it. */
export type StatusEntry = {
  tripId: string;
  tripCountryId: string;
  code: string;
  status: string;
  arrive: string | null;
  depart: string | null;
};

export type MapCountryState = {
  status: MapStatus;
  display?: MapDisplayStatus;
  tripCountryId?: string;
  arrive?: string | null;
  depart?: string | null;
  tripTitle?: string;
};

/**
 * Map state per country code. `onlyTrips` limits it to those trips; `prefer` picks which trip's dates
 * and link the hover card shows when the status ties (the trip in focus). Dream trips come from `dreamTrips`.
 */
export function countryStates(
  entries: StatusEntry[],
  opts: { dreamTrips: ReadonlySet<string>; tripTitles?: ReadonlyMap<string, string>; onlyTrips?: ReadonlySet<string> | null; prefer?: ReadonlySet<string>; today?: string },
): Record<string, MapCountryState> {
  const out: Record<string, MapCountryState> = {};
  const preferred = (tripId: string) => Boolean(opts.prefer?.has(tripId));
  const tripOf = new Map<string, string>();
  for (const e of entries) {
    if (opts.onlyTrips && !opts.onlyTrips.has(e.tripId)) continue;
    const code = e.code.trim();
    if (!code) continue;
    tripOf.set(e.tripCountryId, e.tripId);
    const own = mapStatusOf(e.status, opts.dreamTrips.has(e.tripId));
    const prev = out[code];
    const status = strongerMapStatus(prev?.status, own);
    // A dream trip is never "ongoing": nobody is on it.
    const ongoing = own !== "visited" && own !== "dream" && isOngoing(e.arrive, e.depart);
    const wasOngoing = prev?.display === "ongoing";
    const prevPreferred = prev?.tripCountryId ? preferred(tripOf.get(prev.tripCountryId) ?? "") : false;
    // This entry speaks for the country when it sets the status, or ties it from the trip in focus.
    const useThis = !prev || status !== prev.status || (own === status && preferred(e.tripId) && !prevPreferred);
    out[code] = {
      status,
      display: status === "visited" ? "visited" : ongoing || wasOngoing ? "ongoing" : status,
      tripCountryId: useThis ? e.tripCountryId : prev!.tripCountryId,
      arrive: useThis ? e.arrive : prev!.arrive,
      depart: useThis ? e.depart : prev!.depart,
      tripTitle: useThis ? opts.tripTitles?.get(e.tripId) : prev!.tripTitle,
    };
  }
  return out;
}

export type StatusCounts = Record<MapStatus, number>;

export function statusCounts(states: Record<string, { status: MapStatus }>): StatusCounts {
  const out: StatusCounts = { visited: 0, planned: 0, wishlist: 0, dream: 0 };
  for (const s of Object.values(states)) out[s.status]++;
  return out;
}
