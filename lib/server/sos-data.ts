import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { extrasOf, isStay, isTransport, liveBookings } from "@/lib/booking-model";
import { countryName } from "@/lib/countries";
import { mergeCountryInfo } from "@/lib/country-info";
import { languageName } from "@/lib/language/catalog";
import { emergencyPhrases, taxiPhrase, type EmergencyPhrase } from "@/lib/language/emergency";
import { readPrefs } from "@/lib/prefs";
import { languagesForCountry } from "@/lib/server/language";
import { languageAiOn } from "@/lib/server/language-ai";
import { SOS_VERSION, type SosData, type SosTrip } from "@/lib/sos";
import type { Booking, Trip } from "@/lib/types";
import { getVaultState } from "@/lib/vault";

/** How many upcoming trips the page (and its offline copy) carries, besides the current and the last one. */
const UPCOMING = 2;
const MAX_PLACES = 60;

const isReal = (t: Pick<Trip, "is_sample" | "status" | "archived_at">) => !t.is_sample && t.status !== "dreaming" && !t.archived_at;

/** The trips the SOS page offers: ongoing ones, the next few and the last one. Real trips only. */
export function sosTrips<T extends Pick<Trip, "id" | "is_sample" | "status" | "archived_at" | "start_date" | "end_date">>(trips: T[], today: string): T[] {
  const real = trips.filter((t) => isReal(t) && t.start_date && t.end_date);
  const ahead = real.filter((t) => t.end_date! >= today).sort((a, b) => a.start_date!.localeCompare(b.start_date!));
  const current = ahead.filter((t) => t.start_date! <= today);
  const upcoming = ahead.filter((t) => t.start_date! > today).slice(0, UPCOMING);
  const last = real.filter((t) => t.end_date! < today).sort((a, b) => b.end_date!.localeCompare(a.end_date!))[0];
  return [...current, ...upcoming, ...(last ? [last] : [])];
}

const day = (v: string | null | undefined) => (v && v.length >= 10 ? v.slice(0, 10) : null);

/**
 * Everything the SOS page shows that isn't PIN-locked, for the current, next and last real trips.
 * Errors from optional tables (migrations not run yet) leave their part empty rather than failing the page.
 */
export async function loadSosData(db: ServerSupabase, today: string): Promise<SosData> {
  const [settingsRes, tripsRes, vault] = await Promise.all([db.from("settings").select("*").maybeSingle(), db.from("trips").select("*"), getVaultState()]);
  const settings = settingsRes.data;
  const prefs = readPrefs((settings as { prefs?: unknown } | null)?.prefs);
  const trips = sosTrips((tripsRes.data ?? []) as Trip[], today);
  const tripIds = trips.map((t) => t.id);
  const ids = tripIds.length ? tripIds : ["00000000-0000-0000-0000-000000000000"];

  const [countriesRes, bookingsRes, overridesRes] = await Promise.all([
    db.from("trip_countries").select("*").in("trip_id", ids).order("order_index"),
    db.from("bookings").select("*").in("trip_id", ids),
    db.from("country_info_overrides").select("*"),
  ]);
  const countries = countriesRes.data ?? [];
  const countryIds = countries.map((c) => c.id);
  const citiesRes = await db.from("cities").select("*").in("trip_country_id", countryIds.length ? countryIds : ["00000000-0000-0000-0000-000000000000"]).order("order_index");
  const cities = citiesRes.data ?? [];
  const cityIds = cities.map((c) => c.id);
  const placesRes = await db.from("places").select("*").in("city_id", cityIds.length ? cityIds : ["00000000-0000-0000-0000-000000000000"]);
  const places = (placesRes.data ?? []).filter((p) => p.status !== "skipped");
  const placeById = new Map(places.map((p) => [p.id, p]));
  const overrides = new Map((overridesRes.data ?? []).map((o) => [o.country_code, o]));
  const bookings = liveBookings((bookingsRes.data ?? []) as Booking[]);

  const codes = [...new Set(countries.map((c) => c.country_code))];
  const langsByCode = new Map(await Promise.all(codes.map(async (code) => [code, await languagesForCountry(db, code)] as const)));

  const out: SosTrip[] = trips.map((t) => {
    const own = countries.filter((c) => c.trip_id === t.id);
    const ownIds = new Set(own.map((c) => c.id));
    const ownCities = cities.filter((c) => ownIds.has(c.trip_country_id));
    const ownCityIds = new Set(ownCities.map((c) => c.id));
    const mine = bookings.filter((b) => b.trip_id === t.id);
    return {
      id: t.id,
      title: t.title,
      start: t.start_date,
      end: t.end_date,
      countries: own.map((c) => {
        const info = mergeCountryInfo(c.country_code, overrides.get(c.country_code));
        return {
          id: c.id,
          code: c.country_code,
          name: countryName(c.country_code),
          arrive: c.arrive_date,
          depart: c.depart_date,
          numbers: { general: info.emergency_general.value, police: info.emergency_police.value, ambulance: info.emergency_ambulance.value, fire: info.emergency_fire.value },
          embassy: {
            name: info.embassy_name.value,
            phone: info.embassy_phone.value,
            emergencyPhone: info.embassy_emergency_phone.value,
            email: info.embassy_email.value,
            address: info.embassy_address.value,
            url: info.embassy_url.value,
          },
          languages: langsByCode.get(c.country_code) ?? [],
        };
      }),
      cities: ownCities.map((c) => ({ id: c.id, countryId: c.trip_country_id, name: c.name, arrive: c.arrive_date, depart: c.depart_date, tz: c.timezone, lat: c.lat, lng: c.lng })),
      stays: mine
        .filter((b) => isStay(b.type))
        .map((b) => {
          const x = extrasOf(b);
          const place = b.place_id ? placeById.get(b.place_id) : undefined;
          return {
            id: b.id,
            title: b.title,
            address: b.to_label ?? place?.address ?? null,
            localAddress: x.details.local_address ?? null,
            translit: x.details.local_translit ?? null,
            phone: x.details.phone ?? place?.phone ?? null,
            lat: x.details.to?.lat ?? place?.lat ?? null,
            lng: x.details.to?.lng ?? place?.lng ?? null,
            checkIn: day(b.start_at),
            checkOut: day(b.end_at),
            cityId: b.city_id,
            countryId: b.trip_country_id,
          };
        })
        .sort((a, b) => (a.checkIn ?? "").localeCompare(b.checkIn ?? "")),
      transport: mine
        .filter((b) => isTransport(b.type) && b.start_at)
        .map((b) => {
          const x = extrasOf(b);
          const from = x.details.from;
          return {
            id: b.id,
            type: b.type,
            title: b.title,
            departLocal: b.start_at,
            tz: x.startTz,
            fromName: from?.name ?? b.from_label ?? null,
            fromCode: from?.code ?? null,
            fromCity: from?.city ?? x.fromCity,
            lat: from?.lat ?? null,
            lng: from?.lng ?? null,
          };
        }),
      places: places
        .filter((p) => ownCityIds.has(p.city_id))
        .slice(0, MAX_PLACES)
        .map((p) => ({ id: p.id, name: p.name, address: p.address, localAddress: p.local_address ?? null, translit: p.local_translit ?? null, lat: p.lat, lng: p.lng, cityId: p.city_id })),
    };
  });

  // Emergency phrases for every local language of these trips: mine from the phrasebook, then the bundled ones.
  const langs = [...new Set(out.flatMap((t) => t.countries.flatMap((c) => c.languages)))];
  const phrasesRes = langs.length ? await db.from("phrases").select("language, english, local_text, transliteration, category").in("language", langs) : { data: [] };
  const phrases: SosData["phrases"] = {};
  for (const lang of langs) {
    const own = (phrasesRes.data ?? []).filter((p) => p.language === lang);
    const mine: EmergencyPhrase[] = own.filter((p) => p.category === "Emergency").map((p) => ({ english: p.english, local: p.local_text, translit: p.transliteration }));
    const all: EmergencyPhrase[] = own.map((p) => ({ english: p.english, local: p.local_text, translit: p.transliteration }));
    phrases[lang] = { name: languageName(lang), list: emergencyPhrases(lang, mine), taxi: taxiPhrase(lang, all) };
  }

  return {
    version: SOS_VERSION,
    generatedAt: new Date().toISOString(),
    home: { city: settings?.home_city ?? null, tz: settings?.home_timezone ?? null },
    passportCountry: settings?.passport_country ?? null,
    contacts: prefs.safety.contacts,
    trips: out,
    phrases,
    checklists: Object.fromEntries(Object.entries(prefs.sos.checklists).filter(([id]) => tripIds.includes(id))),
    ai: await languageAiOn(db),
    hasPin: vault.hasPin,
  };
}
