/**
 * The rows a new trip is made of, whether it is typed into the "New trip" form, duplicated or copied from
 * another trip. Pure: the server inserts what this returns.
 *
 * Copied: stops, cities, places, itinerary days and items, country budgets and planned costs.
 * Left behind: bookings, packing, documents, memories and money actually spent.
 */
import { addYears, differenceInCalendarDays } from "date-fns";
import { daysBetween, isoDate, shiftIso, toDate } from "@/lib/dates";
import type { City, Expense, ItineraryDay, ItineraryItem, Photo, Place, Trip, TripCountry } from "@/lib/types";

export type CopySource = {
  trip: Trip;
  countries: TripCountry[];
  cities: City[];
  places: Place[];
  days: ItineraryDay[];
  items: ItineraryItem[];
  /** Planned costs only. */
  expenses: Expense[];
  /** The photo rows behind the covers, so a copy keeps the picture and its credit. */
  covers: Photo[];
};

export type DraftCity = { sourceId?: string; name: string; lat: number | null; lng: number | null };
export type DraftStop = { sourceId?: string; code: string; cities: DraftCity[] };

/** The route of an existing trip, as the form would hold it. */
export function stopsOf(source: Pick<CopySource, "countries" | "cities">): DraftStop[] {
  return [...source.countries]
    .sort((a, b) => a.order_index - b.order_index)
    .map((c) => ({
      sourceId: c.id,
      code: c.country_code.trim(),
      cities: source.cities
        .filter((x) => x.trip_country_id === c.id)
        .sort((a, b) => a.order_index - b.order_index)
        .map((x) => ({ sourceId: x.id, name: x.name, lat: x.lat, lng: x.lng })),
    }));
}

/**
 * Shares the nights between `count` stops as evenly as whole days allow. A stop is left on the day the
 * next one is reached, so there are no gaps.
 */
export function splitDates(start: string, end: string, count: number): { arrive: string; depart: string }[] {
  const nights = Math.max(0, daysBetween(start, end) - 1);
  const at = (i: number) => shiftIso(start, Math.floor((i * nights) / count));
  return Array.from({ length: count }, (_, i) => ({ arrive: at(i), depart: at(i + 1) }));
}

const gap = (from: string, to: string) => differenceInCalendarDays(toDate(to)!, toDate(from)!);

const anchorOf = (source: CopySource) => source.trip.start_date ?? source.countries.flatMap((c) => (c.arrive_date ? [c.arrive_date] : [])).sort()[0] ?? null;

/** Duplicate: the same trip, starting one year later. */
export function duplicateDates(source: CopySource) {
  const anchor = anchorOf(source);
  if (!anchor) return { start_date: source.trip.start_date, end_date: source.trip.end_date, offset: 0 };
  const offset = gap(anchor, isoDate(addYears(toDate(anchor)!, 1)));
  const move = (d: string | null) => (d ? shiftIso(d, offset) : null);
  return { start_date: move(source.trip.start_date), end_date: move(source.trip.end_date), offset };
}

type Row = Record<string, unknown>;
export type TripPlan = { countries: Row[]; cities: Row[]; places: Row[]; days: Row[]; items: Row[]; expenses: Row[]; covers: Row[] };

export function planTrip({
  tripId,
  start,
  end,
  stops,
  source = null,
  offset,
  makeId,
  today,
  timezone = () => null,
}: {
  tripId: string;
  start: string | null;
  end: string | null;
  stops: DraftStop[];
  source?: CopySource | null;
  /** Days to move the copied dates by. Left out, it follows the new start date. */
  offset?: number;
  makeId: () => string;
  today: string;
  timezone?: (lat: number | null, lng: number | null) => string | null;
}): TripPlan {
  const plan: TripPlan = { countries: [], cities: [], places: [], days: [], items: [], expenses: [], covers: [] };
  const from = new Map(source?.countries.map((c) => [c.id, c]));
  const fromCity = new Map(source?.cities.map((c) => [c.id, c]));
  const anchor = source ? anchorOf(source) : null;
  const move = offset ?? (anchor && start ? gap(anchor, start) : 0);
  const shift = (d: string | null | undefined) => (d ? shiftIso(d, move) : null);

  // The old dates are only moved as they are while the route and the length are the same; else they are re-shared.
  const sourceRoute = source ? [...source.countries].sort((a, b) => a.order_index - b.order_index).map((c) => c.id) : [];
  const sameRoute = source !== null && stops.length === sourceRoute.length && stops.every((s, i) => s.sourceId === sourceRoute[i]);
  const sameLength = !start || !end || !source?.trip.start_date || !source.trip.end_date || daysBetween(start, end) === daysBetween(source.trip.start_date, source.trip.end_date);
  const keep = sameRoute && sameLength;
  const shared = !keep && start && end && stops.length ? splitDates(start, end, stops.length) : null;

  const countryIds = new Map<string, string>();
  const cityIds = new Map<string, string>();
  const placeIds = new Map<string, string>();
  const dayIds = new Map<string, string>();
  /** How each copied country's dates moved, for the days inside it. */
  const moved = new Map<string, { was: string | null; arrive: string | null; depart: string | null }>();
  const cover = (path: string | null | undefined, type: Photo["entity_type"], entityId: string) => {
    const photo = path ? source?.covers.find((p) => p.path === path) : undefined;
    if (!photo) return null;
    plan.covers.push({ entity_type: type, entity_id: entityId, path: photo.path, thumb_path: photo.thumb_path, width: photo.width, height: photo.height, source: photo.source, attribution: photo.attribution, order_index: 0 });
    return photo.path;
  };
  const visitedAgain = (status: string) => (status === "visited" ? "planned" : status);

  stops.forEach((stop, index) => {
    const old = stop.sourceId ? from.get(stop.sourceId) : undefined;
    const id = makeId();
    const arrive = keep ? shift(old?.arrive_date) : (shared?.[index]?.arrive ?? null);
    const depart = keep ? shift(old?.depart_date) : (shared?.[index]?.depart ?? null);
    plan.countries.push({
      id,
      trip_id: tripId,
      country_code: stop.code,
      order_index: index,
      arrive_date: arrive,
      depart_date: depart,
      status: old ? visitedAgain(old.status) : "planned",
      budget: old?.budget ?? null,
      notes: old?.notes ?? null,
      transport_mode: old?.transport_mode ?? null,
      transport_note: old?.transport_note ?? null,
      cover_path: cover(old?.cover_path, "country", id),
    });
    if (old) {
      countryIds.set(old.id, id);
      moved.set(old.id, { was: old.arrive_date, arrive, depart });
    }

    const cityDates = !keep && arrive && depart && stop.cities.length ? splitDates(arrive, depart, stop.cities.length) : null;
    stop.cities.forEach((city, i) => {
      const was = city.sourceId ? fromCity.get(city.sourceId) : undefined;
      const cityId = makeId();
      plan.cities.push({
        id: cityId,
        trip_country_id: id,
        name: city.name,
        lat: city.lat,
        lng: city.lng,
        order_index: i,
        arrive_date: keep ? shift(was?.arrive_date) : (cityDates?.[i]?.arrive ?? null),
        depart_date: keep ? shift(was?.depart_date) : (cityDates?.[i]?.depart ?? null),
        status: was ? visitedAgain(was.status) : "planned",
        timezone: was?.timezone ?? timezone(city.lat, city.lng),
        notes: was?.notes ?? null,
        transport_mode: was?.transport_mode ?? null,
        transport_note: was?.transport_note ?? null,
        cover_path: cover(was?.cover_path, "city", cityId),
      });
      if (was) cityIds.set(was.id, cityId);
    });
  });

  if (!source) return plan;

  for (const p of source.places) {
    const cityId = cityIds.get(p.city_id);
    if (!cityId) continue;
    const id = makeId();
    placeIds.set(p.id, id);
    const { name, category, address, lat, lng, opening_hours, url, notes, cost_estimate, cost_currency, geocode_status, geocoded_at } = p;
    plan.places.push({ id, city_id: cityId, name, category, address, lat, lng, opening_hours, url, notes, cost_estimate, cost_currency, geocode_status, geocoded_at, status: visitedAgain(p.status), rating: null, cover_path: cover(p.cover_path, "place", id) });
  }

  for (const d of source.days) {
    const countryId = countryIds.get(d.trip_country_id);
    if (!countryId) continue;
    const at = moved.get(d.trip_country_id)!;
    let date: string | null = null;
    if (keep) date = shift(d.date);
    else if (d.date && at.was && at.arrive) {
      const next = shiftIso(at.arrive, gap(at.was, d.date));
      // A shorter stay keeps the plan for the days that no longer fit, without claiming a date for them.
      date = at.depart && next > at.depart ? null : next;
    }
    const id = makeId();
    dayIds.set(d.id, id);
    plan.days.push({ id, trip_country_id: countryId, city_id: d.city_id ? (cityIds.get(d.city_id) ?? null) : null, day_number: d.day_number, date, title: d.title, notes: d.notes });
  }

  for (const i of source.items) {
    const dayId = dayIds.get(i.day_id);
    if (!dayId) continue;
    plan.items.push({ id: makeId(), day_id: dayId, title: i.title, type: i.type, start_time: i.start_time, end_time: i.end_time, notes: i.notes, order_index: i.order_index, place_id: i.place_id ? (placeIds.get(i.place_id) ?? null) : null, done: false });
  }

  for (const e of source.expenses) {
    if (e.kind !== "planned") continue;
    plan.expenses.push({
      id: makeId(),
      trip_id: tripId,
      trip_country_id: e.trip_country_id ? (countryIds.get(e.trip_country_id) ?? null) : null,
      city_id: e.city_id ? (cityIds.get(e.city_id) ?? null) : null,
      date: shift(e.date) ?? today,
      title: e.title,
      category: e.category,
      kind: "planned",
      amount: e.amount,
      currency: e.currency,
      fx_rate: e.fx_rate,
      amount_base: e.amount_base,
      payment_method: e.payment_method,
      notes: e.notes,
    });
  }

  return plan;
}
