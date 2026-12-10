/**
 * The SOS page's data and the choices it makes from it: which trip and city "now" is, tonight's stay, the
 * emergency numbers (with 112 as the fallback), taxi destinations and the lost-passport checklist.
 * The payload holds nothing PIN-locked: insurance and the medical card come from /api/sos/private.
 * Pure: server, browser and tests.
 */
import type { EmergencyContact } from "@/lib/prefs";
import type { EmergencyPhrase } from "@/lib/language/emergency";
import type { MedicalCard } from "@/lib/medical";
import { placeOnDate } from "@/lib/stay";

export const SOS_VERSION = 1;
/** International mobile emergency number, used when a country's numbers are missing. */
export const FALLBACK_NUMBER = "112";
/** The floating SOS button shows from this many days before a trip starts. */
export const SOS_LEAD_DAYS = 1;

export type SosNumbers = { general: string | null; police: string | null; ambulance: string | null; fire: string | null };
export type SosEmbassy = { name: string | null; phone: string | null; emergencyPhone: string | null; email: string | null; address: string | null; url: string | null };

export type SosCountry = {
  id: string;
  code: string;
  name: string;
  arrive: string | null;
  depart: string | null;
  numbers: SosNumbers;
  embassy: SosEmbassy;
  /** Local languages (BCP-47), the first is the main one. */
  languages: string[];
};

export type SosCity = { id: string; countryId: string; name: string; arrive: string | null; depart: string | null; tz: string | null; lat: number | null; lng: number | null };

export type SosStay = {
  id: string;
  title: string;
  address: string | null;
  localAddress: string | null;
  translit: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  /** Check-in and check-out dates (YYYY-MM-DD). */
  checkIn: string | null;
  checkOut: string | null;
  cityId: string | null;
  countryId: string | null;
};

export type SosTransport = {
  id: string;
  type: string;
  title: string;
  /** Local wall time of departure, "2027-01-20T08:00". */
  departLocal: string | null;
  tz: string | null;
  fromName: string | null;
  fromCode: string | null;
  fromCity: string | null;
  lat: number | null;
  lng: number | null;
};

export type SosPlace = { id: string; name: string; address: string | null; localAddress: string | null; translit: string | null; lat: number | null; lng: number | null; cityId: string };

export type SosTrip = {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  countries: SosCountry[];
  cities: SosCity[];
  stays: SosStay[];
  transport: SosTransport[];
  places: SosPlace[];
};

export type SosData = {
  version: number;
  generatedAt: string;
  home: { city: string | null; tz: string | null };
  passportCountry: string | null;
  contacts: EmergencyContact[];
  trips: SosTrip[];
  /** Emergency phrases and the taxi line per language. */
  phrases: Record<string, { name: string; list: EmergencyPhrase[]; taxi: EmergencyPhrase | null }>;
  checklists: Record<string, Record<string, boolean>>;
  /** Whether "Translate with AI" can be offered. */
  ai: boolean;
  /** A PIN exists: insurance and the medical card can be shown. */
  hasPin: boolean;
};

export type TripPick = { trip: SosTrip; when: "current" | "next" | "last" } | null;

type Dated = { start: string | null; end: string | null };

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Ongoing (from the day before it starts), else the next one, else the last one. */
export function pickTrip<T extends Dated>(trips: T[], today: string): { trip: T; when: "current" | "next" | "last" } | null {
  const dated = trips.filter((t) => t.start && t.end);
  const current = dated.find((t) => addDays(t.start!, -SOS_LEAD_DAYS) <= today && today <= t.end!);
  if (current) return { trip: current, when: "current" };
  const next = dated.filter((t) => t.start! > today).sort((a, b) => a.start!.localeCompare(b.start!))[0];
  if (next) return { trip: next, when: "next" };
  const last = dated.filter((t) => t.end! < today).sort((a, b) => b.end!.localeCompare(a.end!))[0];
  return last ? { trip: last, when: "last" } : null;
}

/** Whether the floating SOS button shows: a real trip runs today, or starts tomorrow. */
export function sosActive(trips: Dated[], today: string) {
  return trips.some((t) => t.start && t.end && addDays(t.start, -SOS_LEAD_DAYS) <= today && today <= t.end);
}

/** The date the page is about: today inside the trip, else its first day (before) or last day (after). */
export function contextDate(trip: Dated, today: string): string {
  if (trip.start && today < trip.start) return trip.start;
  if (trip.end && today > trip.end) return trip.end;
  return today;
}

/** The city (and country) of a date, through the shared lookup. Falls back to the trip's first stop. */
export function cityOnDate(trip: SosTrip, date: string): { country: SosCountry | null; city: SosCity | null } {
  const countries = trip.countries.map((c) => ({ id: c.id, trip_id: trip.id, arrive_date: c.arrive, depart_date: c.depart }));
  const cities = trip.cities.map((c) => ({ id: c.id, trip_country_id: c.countryId, arrive_date: c.arrive, depart_date: c.depart }));
  const best = placeOnDate(date, trip.id, countries, cities).best;
  const country = trip.countries.find((c) => c.id === best?.countryId) ?? trip.countries[0] ?? null;
  const city = (best?.cityId ? trip.cities.find((c) => c.id === best.cityId) : null) ?? trip.cities.find((c) => c.countryId === country?.id) ?? null;
  return { country, city };
}

/** Tonight's stay: checked in on or before the date and checking out after it. Else the next one in the trip. */
export function stayTonight(stays: SosStay[], date: string): SosStay | null {
  const tonight = stays.find((s) => s.checkIn && s.checkOut && s.checkIn <= date && date < s.checkOut);
  if (tonight) return tonight;
  return [...stays].filter((s) => s.checkIn && s.checkIn >= date).sort((a, b) => a.checkIn!.localeCompare(b.checkIn!))[0] ?? null;
}

export type NumberTile = { key: "general" | "police" | "ambulance" | "fire"; number: string };

/** The call tiles. With no numbers at all, a single 112 tile and `fallback: true`. */
export function numberTiles(numbers: SosNumbers | null | undefined): { tiles: NumberTile[]; fallback: boolean } {
  const keys = ["general", "police", "ambulance", "fire"] as const;
  const tiles = keys.filter((k) => numbers?.[k]?.trim()).map((k) => ({ key: k, number: numbers![k]!.trim() }));
  if (tiles.length) return { tiles, fallback: false };
  return { tiles: [{ key: "general", number: FALLBACK_NUMBER }], fallback: true };
}

/** The next departure from now on: its airport or station is a taxi destination. */
export function nextDeparture(transport: SosTransport[], nowLocalDate: string): SosTransport | null {
  return [...transport].filter((t) => t.departLocal && t.departLocal.slice(0, 10) >= nowLocalDate).sort((a, b) => a.departLocal!.localeCompare(b.departLocal!))[0] ?? null;
}

export type TaxiTarget = { id: string; kind: "stay" | "place" | "departure"; label: string; address: string | null; localAddress: string | null; translit: string | null; lat: number | null; lng: number | null };

/** Destinations for the taxi card: tonight's stay first, then the next departure, then saved places of the city. */
export function taxiTargets(trip: SosTrip, stay: SosStay | null, cityId: string | null, nowLocalDate: string): TaxiTarget[] {
  const out: TaxiTarget[] = [];
  if (stay) out.push({ id: `stay:${stay.id}`, kind: "stay", label: stay.title, address: stay.address, localAddress: stay.localAddress, translit: stay.translit, lat: stay.lat, lng: stay.lng });
  const dep = nextDeparture(trip.transport, nowLocalDate);
  if (dep) {
    const name = [dep.fromName, dep.fromCode ? `(${dep.fromCode})` : null].filter(Boolean).join(" ") || dep.title;
    out.push({ id: `dep:${dep.id}`, kind: "departure", label: name, address: [dep.fromName, dep.fromCity].filter(Boolean).join(", ") || null, localAddress: null, translit: null, lat: dep.lat, lng: dep.lng });
  }
  const places = trip.places.filter((p) => !cityId || p.cityId === cityId);
  for (const p of places) out.push({ id: `place:${p.id}`, kind: "place", label: p.name, address: p.address, localAddress: p.localAddress, translit: p.translit, lat: p.lat, lng: p.lng });
  return out;
}

export const LOST_PASSPORT_STEPS = ["embassy", "police", "copy", "airline"] as const;
export type LostPassportStep = (typeof LOST_PASSPORT_STEPS)[number];

/** Map links: a pin, and directions to it. Coordinates win over an address. */
export function mapHref(p: { lat?: number | null; lng?: number | null; address?: string | null; label?: string | null }): string | null {
  if (p.lat != null && p.lng != null) return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  const q = [p.label, p.address].filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

export function directionsHref(p: { lat: number; lng: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}

/** An SMS body with a map link to a position, for "Share my location" where the Web Share API is missing. */
export function locationSmsHref(lat: number, lng: number, address: string | null, message: string) {
  const body = `${message} ${address ? `${address} ` : ""}https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `sms:?&body=${encodeURIComponent(body)}`;
}

/** "41.40338, 2.17403" */
export const formatCoords = (lat: number, lng: number) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/** Digits-only WhatsApp link for a phone number. */
export function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 6 ? `https://wa.me/${digits}` : null;
}

export function telegramHref(user: string) {
  const name = user.replace(/^@/, "").trim();
  return /^[A-Za-z0-9_]{3,40}$/.test(name) ? `https://t.me/${name}` : null;
}

/** Straight-line distance in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type SosInsurance = {
  id: string;
  title: string;
  insurer: string | null;
  hotline: string | null;
  policyNo: string | null;
  tripId: string | null;
  tripCountryId: string | null;
  from: string | null;
  to: string | null;
};

export type SosPrivate =
  /** No PIN set: these sections stay off until one is. */
  | { state: "no_pin" }
  | { state: "locked"; pinLength: number | null; lockedUntil: string | null }
  | { state: "open"; insurance: SosInsurance[]; medical: MedicalCard; migrationNeeded: boolean; generatedAt: string };

/** The policy that covers a trip: linked to it (or one of its countries), else a general one valid on its dates. */
export function insuranceFor(list: SosInsurance[], trip: { id: string; start: string | null; end: string | null; countryIds: string[] }): SosInsurance | null {
  const linked = list.find((d) => d.tripId === trip.id || (d.tripCountryId && trip.countryIds.includes(d.tripCountryId)));
  if (linked) return linked;
  return list.find((d) => !d.tripId && !d.tripCountryId && (!d.from || !trip.start || d.from <= trip.start) && (!d.to || !trip.end || d.to >= trip.end)) ?? null;
}
