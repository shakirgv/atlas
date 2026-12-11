import { tr } from "@/lib/i18n";
/**
 * What the trip page shows, worked out from rows that are already loaded. Pure, so the page, the preview
 * and the tests build the same screen.
 */
import { formatDate } from "@/lib/format";

import { countryAnchor } from "@/lib/countries";
import { daysBetween, toDate } from "@/lib/dates";
import { destinationCurrency } from "@/lib/good-to-know";
import { buildLegs, type HomeStop, type Stop } from "@/lib/route";
import { buildRouteView, COMPACT_ROUTE_OVER } from "@/lib/route-view";
import { bookingDate } from "@/lib/timeline";
import { budgetWidget, nextBooking, nextPlace, packingWidget } from "@/lib/trip-overview";
import { tripLegs } from "@/lib/trip-route";
import { spanText, tripCountdown } from "@/lib/trip-status";
import { prepSummary, progressFor, tripBudget } from "@/lib/trip-view";
import type { OverviewData } from "@/components/trips/trip-overview";
import type { Graph } from "@/lib/data";
import type { Trip, TripStatus } from "@/lib/types";

export function tripPageModel({
  trip,
  g,
  stops,
  home,
  today,
  baseCurrency,
  rates,
}: {
  trip: Trip;
  g: Graph;
  /** Route stops with coordinates and time zones. */
  stops: Stop[];
  home: HomeStop;
  today: string;
  baseCurrency: string;
  rates: Record<string, number> | null;
}) {
  const status = trip.status as TripStatus;
  const place = { name: home.name, lat: home.lat, lng: home.lng };

  const placeCounts: Record<string, number> = {};
  const countryOfCity = new Map(g.cities.map((c) => [c.id, c.trip_country_id]));
  for (const p of g.places) {
    const id = countryOfCity.get(p.city_id);
    if (id) placeCounts[id] = (placeCounts[id] ?? 0) + 1;
  }
  const dayCounts: Record<string, number> = {};
  for (const d of g.days) dayCounts[d.trip_country_id] = (dayCounts[d.trip_country_id] ?? 0) + 1;

  const route = buildRouteView({
    countries: g.countries,
    cities: g.cities,
    stops,
    legs: buildLegs(stops, home),
    tripLegs: tripLegs({ countries: g.countries, cities: g.cities, days: g.days, items: g.items, bookings: g.bookings, home: place }),
    homeName: home.name,
    placeCounts,
    dayCounts,
  });
  const progress = status === "completed" ? null : progressFor(trip, g, g.documents, today, place, { documents: g.documents, bookings: g.bookings, entries: g.entries });

  const big = route.stops.length > COMPACT_ROUTE_OVER;
  const days = daysBetween(trip.start_date, trip.end_date);
  const caption = big ? [tr("units.countries", { count: route.stops.length }), days ? spanText(days) : null].filter(Boolean).join(" · ") : status === "dreaming" ? null : tripCountdown(trip, today);
  const head = {
    prep: progress ? prepSummary(progress) : null,
    caption,
    mapPoints: stops.length ? [home, ...stops, home].map((p) => ({ lat: p.lat, lng: p.lng })) : [],
    big,
  };

  const next = nextPlace(route.stops, status, today);
  const anchor = next ? stops.find((s) => s.tripCountryId === next.id && s.lat != null && s.lng != null) : undefined;
  const fallback = next ? countryAnchor(next.code) : null;
  const point = anchor ? { lat: anchor.lat!, lng: anchor.lng! } : fallback ? { lat: fallback[0], lng: fallback[1] } : null;
  const weatherDate = next ? (next.arrive ? (next.arrive > today ? next.arrive : today) : trip.start_date) : null;
  const code = next ? destinationCurrency(next.code) : null;
  const rate = code && code !== baseCurrency ? rates?.[code] : undefined;
  const upcoming = nextBooking(g.bookings, today);

  const data: OverviewData = {
    stats: { cities: g.cities.length, days: g.days.length, places: g.places.length, placesVisited: g.places.filter((p) => p.status === "visited").length },
    progress,
    budget: budgetWidget({ status, total: tripBudget(trip, g.countries), expenses: g.expenses }),
    weather: next && point && weatherDate ? { name: anchor?.name ?? next.name, ...point, month: Number(weatherDate.slice(5, 7)) } : null,
    currency: code && rate ? { base: baseCurrency, code, rate, country: next!.name } : null,
    booking: upcoming
      ? {
          title: upcoming.title,
          // The wall-clock time as it was entered: it is local to where it happens.
          when: `${formatDate(toDate(bookingDate(upcoming.start_at))!, "EEE d MMM yyyy")}${upcoming.start_at!.length > 10 ? ` · ${upcoming.start_at!.slice(11, 16)}` : ""}`,
          code: upcoming.confirmation_no,
        }
      : null,
    packing: packingWidget({ status, start: trip.start_date, today, items: g.packing }),
    memories: g.memories.length || status === "ongoing" || status === "completed" ? g.memories : null,
  };

  return { route, head, data };
}
