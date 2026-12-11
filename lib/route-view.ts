import { tr } from "@/lib/i18n";
/**
 * The route of one trip as the trip page shows it: country stops, their city legs, the way out from home
 * and the way back, plus the continent groups of a big trip. Pure.
 */
import { SEVEN_CONTINENTS, continentOfCountry } from "@/lib/continents";
import { daysBetween } from "@/lib/dates";
import type { JetLag } from "@/lib/jetlag";
import type { Leg, Stop } from "@/lib/route";
import { nightsOf, type LegBooking, type TripLeg } from "@/lib/trip-legs";
import type { DisplayStatus } from "@/lib/types";

/** More country stops than this and the route switches to its compact form. */
export const COMPACT_ROUTE_OVER = 15;
/** At most this many countries get the large photo cards. */
export const CARD_GRID_UP_TO = 6;

export type LegLine = {
  key: string;
  fromName: string;
  toName: string;
  fromHome: boolean;
  toHome: boolean;
  mode: string | null;
  note: string | null;
  /** The row whose transport the chip edits. The way home has none. */
  owner: { kind: "city" | "country"; id: string } | null;
  jetlag: JetLag | null;
  booking: LegBooking;
  date: string | null;
  toCountryId: string | null;
};

export type CityStop = {
  id: string;
  name: string;
  arrive: string | null;
  depart: string | null;
  nights: number | null;
  /** From the previous city of the same country; null for the first one, whose leg is the country's. */
  leg: LegLine | null;
};

export type CountryStop = {
  id: string;
  code: string;
  name: string;
  flag: string;
  region: string;
  arrive: string | null;
  depart: string | null;
  days: number;
  display: DisplayStatus;
  coverUrl: string | null;
  cities: CityStop[];
  places: number;
  itineraryDays: number;
  /** Into this country: from home for the first one. */
  leg: LegLine | null;
};

export type RouteView = { stops: CountryStop[]; back: LegLine | null; homeName: string };

type Country = { id: string; code: string; name: string; flag: string; order_index: number; arrive_date: string | null; depart_date: string | null; display: DisplayStatus; cover_url: string | null };
type City = { id: string; trip_country_id: string; name: string; order_index: number; arrive_date: string | null; depart_date: string | null };

export const regionOf = (code: string): string => continentOfCountry(code) ?? tr("common.other");
export const REGIONS: string[] = [...SEVEN_CONTINENTS, "Other"];

export function buildRouteView({
  countries,
  cities,
  stops,
  legs,
  tripLegs,
  homeName,
  placeCounts = {},
  dayCounts = {},
}: {
  countries: Country[];
  cities: City[];
  /** Route stops with their time zones, from `buildStops`. */
  stops: Stop[];
  /** The legs between those stops, with jet lag. */
  legs: Leg[];
  /** The same legs with their booking state (lib/trip-route). */
  tripLegs: TripLeg[];
  homeName: string;
  placeCounts?: Record<string, number>;
  dayCounts?: Record<string, number>;
}): RouteView {
  const booked = new Map(tripLegs.map((l) => [l.key, l]));
  const line = (leg: Leg): LegLine => {
    const key = `${leg.from.key}>${leg.to.key}`;
    const b = booked.get(key);
    return {
      key,
      fromName: leg.from.name,
      toName: leg.to.name,
      fromHome: leg.from.kind === "home",
      toHome: false,
      mode: b?.mode ?? leg.to.transport,
      note: leg.to.transportNote,
      owner: leg.to.transportOwner,
      jetlag: leg.jetlag,
      booking: b?.booking ?? null,
      date: b?.date ?? leg.to.arrive,
      toCountryId: leg.to.tripCountryId,
    };
  };
  const into = new Map(legs.map((l) => [l.to.key, line(l)]));
  const stopsOf = new Map<string, Stop[]>();
  for (const s of stops) {
    const list = stopsOf.get(s.tripCountryId);
    if (list) list.push(s);
    else stopsOf.set(s.tripCountryId, [s]);
  }
  const cityRows = new Map(cities.map((c) => [c.id, c]));
  const out: CountryStop[] = [...countries]
    .sort((a, b) => a.order_index - b.order_index)
    .map((c) => {
      const own = stopsOf.get(c.id) ?? [];
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        flag: c.flag,
        region: regionOf(c.code),
        arrive: c.arrive_date,
        depart: c.depart_date,
        days: daysBetween(c.arrive_date, c.depart_date),
        display: c.display,
        coverUrl: c.cover_url,
        places: placeCounts[c.id] ?? 0,
        itineraryDays: dayCounts[c.id] ?? 0,
        leg: own[0] ? (into.get(own[0].key) ?? null) : null,
        cities: own.flatMap((s, i) => {
          const city = s.kind === "city" ? cityRows.get(s.id) : undefined;
          if (!city) return [];
          return [{ id: city.id, name: city.name, arrive: city.arrive_date, depart: city.depart_date, nights: nightsOf(city.arrive_date, city.depart_date), leg: i === 0 ? null : (into.get(s.key) ?? null) }];
        }),
      };
    });
  const ret = tripLegs.find((l) => l.isReturn);
  const back: LegLine | null = ret
    ? { key: ret.key, fromName: ret.from.name, toName: homeName, fromHome: false, toHome: true, mode: ret.mode, note: null, owner: null, jetlag: null, booking: ret.booking, date: ret.date, toCountryId: ret.tripCountryId }
    : null;
  return { stops: out, back, homeName };
}

export type RegionGroup = { key: string; region: string; stops: CountryStop[]; from: string | null; to: string | null; days: number };

/** Stretches of the route spent on one continent, in route order. A continent visited twice appears twice. */
export function regionGroups(stops: CountryStop[]): RegionGroup[] {
  const groups: RegionGroup[] = [];
  for (const stop of stops) {
    const last = groups.at(-1);
    if (last && last.region === stop.region) last.stops.push(stop);
    else groups.push({ key: `${stop.region}-${stop.id}`, region: stop.region, stops: [stop], from: null, to: null, days: 0 });
  }
  for (const g of groups) {
    g.from = g.stops.flatMap((s) => (s.arrive ? [s.arrive] : [])).sort()[0] ?? null;
    g.to = g.stops.flatMap((s) => (s.depart ? [s.depart] : [])).sort().at(-1) ?? null;
    g.days = daysBetween(g.from, g.to);
  }
  return groups;
}

/** The stop under way today, else the next one, else the first. */
export function currentStop(stops: CountryStop[], today: string): CountryStop | null {
  return stops.find((s) => (s.depart ?? s.arrive ?? "") >= today) ?? stops[0] ?? null;
}

/** The stop that holds a date, else the next one after it, else the last. */
export function stopOnDate(stops: CountryStop[], date: string): CountryStop | null {
  return (
    stops.find((s) => s.arrive && s.arrive <= date && date <= (s.depart ?? s.arrive)) ??
    stops.filter((s) => s.arrive && s.arrive >= date).sort((a, b) => a.arrive!.localeCompare(b.arrive!))[0] ??
    stops.at(-1) ??
    null
  );
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export type StopFilter = { query: string; region: string };

/** Matches a country's name or any of its cities, within a region when one is chosen. */
export function filterStops(stops: CountryStop[], { query, region }: StopFilter) {
  const q = fold(query.trim());
  if (!q && !region) return stops;
  return stops.filter((s) => (!region || s.region === region) && (!q || fold(s.name).includes(q) || s.cities.some((c) => fold(c.name).includes(q))));
}
