import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { parsePrint } from "@/lib/print-itinerary";
import { PrintItinerary } from "@/components/itinerary/print-itinerary";
import { buildStops } from "@/lib/route";
import { bookingsOnDate } from "@/lib/day-plan";
import { travelDayLabel, travelDays } from "@/lib/stay";
import { mergeCountryInfo } from "@/lib/country-info";
import { phrasesForCountry } from "@/actions/language";

export const metadata: Metadata = { get title() { return tr("pageTitles.printableItinerary"); } };

/** The whole trip is loaded, so switching between a country, a city, dates or the trip happens on the page without a reload. */
export default async function PrintPage({ searchParams }: PageProps<"/itinerary/print">) {
  const t = await getTranslations();
  const sp = await searchParams;
  const { supabase, scope } = await getScope();
  const { selection, options } = parsePrint(sp);
  let tripId = typeof sp.trip === "string" ? sp.trip : null;
  let countryId = selection.countryId;
  if (!tripId && !countryId && selection.cityId) {
    const { data } = await supabase.from("cities").select("trip_country_id").eq("id", selection.cityId).maybeSingle();
    countryId = data?.trip_country_id ?? null;
  }
  if (!tripId && countryId) {
    const { data } = await supabase.from("trip_countries").select("trip_id").eq("id", countryId).maybeSingle();
    tripId = data?.trip_id ?? null;
  }
  tripId ??= scope.activeTrip?.id ?? null;
  if (!tripId) notFound();
  const g = await loadGraph(supabase, scope.trips, [tripId], { days: true, places: true, bookings: true });
  const trip = g.trips[0];
  if (!trip) notFound();
  const order = new Map(g.countries.map((c, i) => [c.id, i]));
  // A date two consecutive cities share prints as "Moscow → Saint Petersburg".
  const stops = buildStops(g.countries, g.cities);
  const travel = travelDays(stops.map((s) => ({ id: s.id, name: s.name, arrive: s.arrive, depart: s.depart })));
  const days = g.days
    .filter((d) => order.has(d.trip_country_id))
    .sort((a, b) => order.get(a.trip_country_id)! - order.get(b.trip_country_id)! || a.day_number - b.day_number)
    .map((d) => ({
      day: d,
      city: g.cities.find((x) => x.id === d.city_id)?.name ?? null,
      travel: d.date && travel.get(d.date) ? travelDayLabel(travel.get(d.date)!) : null,
      stops: g.items.filter((i) => i.day_id === d.id).sort((a, b) => a.order_index - b.order_index),
      bookings: bookingsOnDate(
        g.bookings.filter((b) => b.trip_country_id === d.trip_country_id || !b.trip_country_id),
        d.date,
      ),
    }));
  // The appendix: each country's emergency numbers, embassy and phrasebook, from its Essentials.
  const codes = Array.from(new Set(g.countries.map((c) => c.country_code.trim())));
  const [{ data: overrides }, phrases] = await Promise.all([
    supabase.from("country_info_overrides").select("*").in("country_code", codes.length ? codes : ["--"]),
    Promise.all(codes.map(async (code) => [code, await phrasesForCountry(code)] as const)),
  ]);
  const essentials = g.countries.map((c) => {
    const code = c.country_code.trim();
    const m = mergeCountryInfo(code, overrides?.find((o) => o.country_code === code));
    const p = phrases.find(([k]) => k === code)?.[1];
    return {
      countryId: c.id,
      numbers: [
        { label: t("itinerary.print.emergencyGeneral"), value: m.emergency_general.value },
        { label: t("itinerary.print.police"), value: m.emergency_police.value },
        { label: t("itinerary.print.ambulance"), value: m.emergency_ambulance.value },
        { label: t("itinerary.print.fire"), value: m.emergency_fire.value },
      ].filter((n): n is { label: string; value: string } => Boolean(n.value)),
      embassy: [m.embassy_name.value, m.embassy_phone.value, m.embassy_emergency_phone.value && `Emergency: ${m.embassy_emergency_phone.value}`, m.embassy_email.value, m.embassy_address.value].filter(Boolean).join("\n") || null,
      phrases: p?.ok ? p.data.languages.map((l) => ({ code: l.code, name: l.name, phrasebook: l.phrasebook })) : [],
    };
  });
  const placeIds = new Set([...days.flatMap((d) => d.stops.map((s) => s.place_id)), ...days.flatMap((d) => d.bookings.map((b) => b.place_id))]);
  return (
    <PrintItinerary
      trip={trip}
      countries={g.countries}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name, trip_country_id: c.trip_country_id, arrive_date: c.arrive_date, depart_date: c.depart_date }))}
      days={days}
      places={g.places.filter((p) => placeIds.has(p.id))}
      essentials={essentials}
      initialSelection={{ ...selection, countryId: countryId ?? selection.countryId }}
      initialOptions={options}
    />
  );
}
