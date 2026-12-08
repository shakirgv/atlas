"use client";
import type { ComponentProps } from "react";
import { MapExplorer } from "@/components/map/map-explorer";
import { AppShell } from "@/components/shell/app-shell";
import { COUNTRIES as WORLD, countryAnchor, countryFlag, countryName } from "@/lib/countries";
import { routeFromLegs, type MapTrip } from "@/lib/map-trips";
import { buildTripLegs, type LegStop } from "@/lib/trip-legs";
import type { TimelineBooking } from "@/lib/timeline";

type Shell = ComponentProps<typeof AppShell>["workspace"];

const HOME = { name: "Baku", lat: 40.41, lng: 49.87 };

type Fixture = { code: string; status: "visited" | "planned" | "wishlist"; arrive: string; depart: string; mode: string; cities: { name: string; lat: number; lng: number; arrive: string; depart: string }[] };

/** Europe sits close together so it clusters; the rest of the route is spread across the world. */
const STOPS: Fixture[] = [
  { code: "KZ", status: "planned", arrive: "2027-03-18", depart: "2027-03-25", mode: "flight", cities: [{ name: "Astana", lat: 51.17, lng: 71.45, arrive: "2027-03-18", depart: "2027-03-20" }, { name: "Almaty", lat: 43.24, lng: 76.95, arrive: "2027-03-20", depart: "2027-03-25" }] },
  { code: "TR", status: "visited", arrive: "2026-03-01", depart: "2026-03-08", mode: "flight", cities: [{ name: "Istanbul", lat: 41.01, lng: 28.98, arrive: "2026-03-01", depart: "2026-03-08" }] },
  { code: "GR", status: "visited", arrive: "2026-03-09", depart: "2026-03-15", mode: "ferry", cities: [{ name: "Athens", lat: 37.98, lng: 23.73, arrive: "2026-03-09", depart: "2026-03-15" }] },
  { code: "IT", status: "visited", arrive: "2026-03-16", depart: "2026-03-28", mode: "flight", cities: [{ name: "Rome", lat: 41.9, lng: 12.5, arrive: "2026-03-16", depart: "2026-03-22" }, { name: "Florence", lat: 43.77, lng: 11.26, arrive: "2026-03-22", depart: "2026-03-28" }] },
  { code: "JP", status: "wishlist", arrive: "2027-02-03", depart: "2027-02-20", mode: "flight", cities: [{ name: "Tokyo", lat: 35.68, lng: 139.65, arrive: "2027-02-03", depart: "2027-02-20" }] },
];

/** Bookings for the Kazakhstan trip: out, between cities, but not the way home. */
const BOOKINGS: TimelineBooking[] = [
  { id: "b1", type: "flight", title: "J2 41 Baku → Astana", from_label: "Baku", to_label: "Astana", start_at: "2027-03-18T08:40:00", end_at: null, confirmation_no: "XK2P", status: "booked", city_id: null },
  { id: "b2", type: "train", title: "Talgo Astana → Almaty", from_label: "Astana", to_label: "Almaty", start_at: "2027-03-20T19:10:00", end_at: null, confirmation_no: null, status: "pending", city_id: null },
];

function trip(id: string, title: string, list: Fixture[], opts: { dream?: boolean; bookings?: TimelineBooking[] } = {}): MapTrip {
  const stops: LegStop[] = list.flatMap((s) =>
    s.cities.length
      ? s.cities.map((c, i) => ({ key: `city:${id}:${c.name}`, name: c.name, lat: c.lat, lng: c.lng, tripCountryId: `${id}:${s.code}`, countryCode: s.code, arrive: c.arrive, depart: c.depart, transport: i === 0 ? s.mode : "train" }))
      : [{ key: `country:${id}:${s.code}`, name: countryName(s.code), lat: countryAnchor(s.code)?.[0] ?? 0, lng: countryAnchor(s.code)?.[1] ?? 0, tripCountryId: `${id}:${s.code}`, countryCode: s.code, arrive: s.arrive, depart: s.depart, transport: s.mode }],
  );
  const legs = buildTripLegs({ stops, home: HOME, bookings: opts.bookings ?? [] });
  return {
    id,
    title,
    status: opts.dream ? "dreaming" : "planning",
    dream: Boolean(opts.dream),
    start: list[0]?.arrive ?? null,
    end: list.at(-1)?.depart ?? null,
    countries: list.map((s) => ({ id: `${id}:${s.code}`, code: s.code, name: countryName(s.code), flag: countryFlag(s.code), status: s.status, arrive: s.arrive, depart: s.depart, transport: s.mode, cities: s.cities.length })),
    route: routeFromLegs(legs),
    cities: list.flatMap((s) => s.cities.map((c) => ({ id: `${id}:${c.name}`, name: c.name, lat: c.lat, lng: c.lng }))),
    legs,
    photos: [],
  };
}

/** "World Tour 2037": every country, as a dream. */
const WORLD_TOUR = trip(
  "t3",
  "World Tour 2037",
  WORLD.filter((c) => countryAnchor(c.cca2)).slice(0, 250).map((c, i) => ({ code: c.cca2, status: "planned" as const, arrive: "2037-01-01", depart: "2037-12-31", mode: i % 3 ? "flight" : "train", cities: [] })),
  { dream: true },
);

const TRIPS: MapTrip[] = [trip("t1", "Kazakhstan spring", STOPS.slice(0, 1), { bookings: BOOKINGS }), trip("t2", "Mediterranean", STOPS.slice(1, 4)), trip("t4", "Japan", STOPS.slice(4)), WORLD_TOUR];

const WORKSPACE = {
  userId: "u",
  email: null,
  settings: { display_name: "Preview" },
  baseCurrency: "USD",
  displayName: "Preview",
  trips: TRIPS.map((t) => ({ id: t.id, title: t.title, status: t.status, start_date: t.start, end_date: t.end, is_sample: false })),
  activeTripId: "t1",
  isAll: false,
  countries: [],
  cities: [],
  vault: { hasPin: false, unlocked: false, pinLength: null, lockedUntil: null },
  sharingEnabled: false,
} as unknown as Shell;

export function MapPreview() {
  return (
    <AppShell workspace={WORKSPACE} sidebarCollapsed={false}>
      <MapExplorer trips={TRIPS} activeTripId="t1" photoBadges={{ cities: [], countries: [] }} />
    </AppShell>
  );
}
