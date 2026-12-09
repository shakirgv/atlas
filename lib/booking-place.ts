/**
 * Where a booking is: the trip country and city it belongs to, the city a journey leaves from, and the
 * time zone of each end. Used on save (to fill empty fields) and on display (old rows without zones).
 * Pure: the airport and zone lookups are passed in, so it runs on the server, in the browser and in tests.
 */
import { codeInLabel, type Airport } from "@/lib/airports";
import { bookingGroup, extrasOf, type Endpoint } from "@/lib/booking-model";
import { distanceKm } from "@/lib/geo";
import { normalizeName } from "@/lib/normalize-name";
import type { Booking } from "@/lib/types";

export type PlaceCountry = { id: string; code: string; name: string; flag: string };
export type PlaceCity = { id: string; trip_country_id: string; name: string; lat: number | null; lng: number | null; tz: string | null };
export type PlaceDay = { date: string | null; city_id: string | null; trip_country_id: string };

export type PlaceCtx = {
  countries: PlaceCountry[];
  cities: PlaceCity[];
  days: PlaceDay[];
  home: { name: string; tz: string | null };
  airport: (code: string | null | undefined) => Airport | null;
};

type BookingLike = Pick<Booking, "type" | "from_label" | "to_label" | "start_at" | "end_at" | "city_id" | "trip_country_id"> & Partial<Pick<Booking, "details" | "start_tz" | "end_tz" | "tz_guessed" | "from_city" | "payment_status" | "status">>;

/** True when the text names this place, as whole words ("Kazan" in "Kazan Passenger station"). */
const names = (text: string | null | undefined, place: string) => {
  const want = normalizeName(place);
  return Boolean(want && text && ` ${normalizeName(text)} `.includes(` ${want} `));
};

function cityNamed(ctx: PlaceCtx, ...texts: (string | null | undefined)[]): PlaceCity | null {
  for (const t of texts) {
    if (!t) continue;
    // The longest name that fits wins: "Nizhny Novgorod" over "Novgorod".
    const hit = ctx.cities.filter((c) => names(t, c.name)).sort((a, b) => b.name.length - a.name.length)[0];
    if (hit) return hit;
  }
  return null;
}

/** The endpoint as typed: the structured one from the form, else the airport its code names. */
function endpointOf(ctx: PlaceCtx, saved: Endpoint | null | undefined, label: string | null): Endpoint | null {
  if (saved?.tz) return saved;
  // A saved code without a zone (or none saved): look the airport up, keeping what was saved.
  const a = ctx.airport(saved?.code ?? codeInLabel(label));
  if (!a) return saved && (saved.city || saved.code) ? saved : null;
  const found: Endpoint = { code: a.code, name: a.name, city: a.city, country: a.country, lat: a.lat, lng: a.lng, tz: a.tz };
  return saved ? { ...found, ...Object.fromEntries(Object.entries(saved).filter(([, v]) => v != null)) } : found;
}

const dayCity = (ctx: PlaceCtx, date: string | null | undefined) => {
  if (!date) return null;
  const d = ctx.days.find((x) => x.date === date.slice(0, 10) && x.city_id);
  return d ? (ctx.cities.find((c) => c.id === d.city_id) ?? null) : null;
};

const nearest = (ctx: PlaceCtx, lat: number | null | undefined, lng: number | null | undefined) => {
  if (lat == null || lng == null) return null;
  let best: { c: PlaceCity; km: number } | null = null;
  for (const c of ctx.cities) {
    if (c.lat == null || c.lng == null) continue;
    const km = distanceKm({ lat, lng }, { lat: c.lat, lng: c.lng });
    if (km < 60 && (!best || km < best.km)) best = { c, km };
  }
  return best?.c ?? null;
};

export type DerivedPlace = { trip_country_id: string | null; city_id: string | null; from_city: string | null };

/**
 * The country and city a booking belongs to: where a journey arrives, where a stay is (its pin, its
 * address, else the itinerary day), and the day's city for a tour. Values already set are kept.
 */
export function derivePlace(b: BookingLike, ctx: PlaceCtx): DerivedPlace {
  const d = extrasOf(b as Booking).details;
  const group = bookingGroup(b.type);
  let city: PlaceCity | null = b.city_id ? (ctx.cities.find((c) => c.id === b.city_id) ?? null) : null;
  let countryCode: string | null = null;
  let fromCity: string | null = b.from_city ?? null;

  if (group === "transport") {
    const to = endpointOf(ctx, d.to, b.to_label);
    const from = endpointOf(ctx, d.from, b.from_label);
    city ??= cityNamed(ctx, to?.city, b.to_label, to?.name);
    countryCode = to?.country ?? null;
    fromCity ??= from?.city ?? cityNamed(ctx, b.from_label)?.name ?? (names(b.from_label, ctx.home.name) ? ctx.home.name : null) ?? (codeInLabel(b.from_label) ? null : b.from_label);
  } else if (group === "stays") {
    city ??= nearest(ctx, d.to?.lat, d.to?.lng) ?? cityNamed(ctx, d.to?.city, b.to_label) ?? dayCity(ctx, b.start_at);
    countryCode = d.to?.country ?? null;
  } else {
    city ??= dayCity(ctx, b.start_at) ?? cityNamed(ctx, d.to?.city, b.from_label, b.to_label);
  }

  const country = b.trip_country_id
    ? (ctx.countries.find((c) => c.id === b.trip_country_id) ?? null)
    : city
      ? (ctx.countries.find((c) => c.id === city!.trip_country_id) ?? null)
      : countryCode
        ? (ctx.countries.find((c) => c.code === countryCode) ?? null)
        : null;
  // A city of another country than the one chosen doesn't belong.
  if (city && country && city.trip_country_id !== country.id) city = null;
  return { trip_country_id: country?.id ?? null, city_id: city?.id ?? null, from_city: fromCity };
}

export type Zones = { start: string | null; end: string | null; guessed: boolean };

/**
 * The zone of each end. Saved zones win; otherwise the endpoint's airport or city, then the linked city,
 * then home when the label names home. One known end stands in for the other. `guessed` is true unless
 * both were saved by hand (022's own guesses are flagged too).
 */
export function zonesOf(b: BookingLike, ctx: PlaceCtx): Zones {
  const x = extrasOf(b as Booking);
  if (x.startTz && x.endTz) return { start: x.startTz, end: x.endTz, guessed: x.tzGuessed };
  const linked = b.city_id ? (ctx.cities.find((c) => c.id === b.city_id)?.tz ?? null) : null;
  const homeTz = (label: string | null | undefined) => (names(label, ctx.home.name) ? ctx.home.tz : null);
  let start: string | null = x.startTz;
  let end: string | null = x.endTz;
  if (bookingGroup(b.type) === "transport") {
    start ??= endpointOf(ctx, x.details.from, b.from_label)?.tz ?? cityNamed(ctx, b.from_label, x.fromCity)?.tz ?? homeTz(b.from_label) ?? homeTz(x.fromCity);
    end ??= endpointOf(ctx, x.details.to, b.to_label)?.tz ?? cityNamed(ctx, b.to_label)?.tz ?? linked ?? homeTz(b.to_label);
  } else {
    const here = x.details.to?.tz ?? linked ?? dayCity(ctx, b.start_at)?.tz ?? cityNamed(ctx, b.to_label, b.from_label)?.tz ?? null;
    start ??= here;
    end ??= here;
  }
  return { start: start ?? end, end: end ?? start, guessed: true };
}
