import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isLegacyCountryTab, resolveCountryTab } from "@/lib/country-tabs";
import { getScope } from "@/lib/scope";
import { coverAttribution, loadGraph } from "@/lib/data";
import { CountryDetail } from "@/components/countries/country-detail";
import { climateStopsFor, countryTimezone, homeStop, tripRoute } from "@/lib/server/route-data";
import { getRates } from "@/lib/fx";
import { destinationCurrency } from "@/lib/good-to-know";
import { HOME_CITY } from "@/lib/next-destination";
import { documentSlots } from "@/lib/document-slots";
import { latestPassport } from "@/lib/entry";
import { placeLinks } from "@/lib/place-duplicates";
import { hotelNames } from "@/lib/closing-notes";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { countryLegs, legCosts, legLabel, mapLegs, stopLegPrices } from "@/lib/leg-costs";
import { loadCountryDishes } from "@/lib/server/food";
import { aiFeatureOn } from "@/lib/server/ai-on";
import { MustTryCard } from "@/components/food/must-try";

export const metadata: Metadata = { get title() { return tr("entry.table.colCountry"); } };

/** "Suggest dishes with AI" in the Must-try card waits for the model. */
export const maxDuration = 60;

export default async function CountryPage({ params, searchParams }: PageProps<"/countries/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tabParam = typeof sp.tab === "string" ? sp.tab : null;
  const subParam = typeof sp.sub === "string" ? sp.sub : null;
  // Old flat links (?tab=itinerary) move to the two-row structure (?tab=plan&sub=itinerary).
  if (isLegacyCountryTab(tabParam, subParam)) {
    const to = resolveCountryTab(tabParam, subParam);
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "tab" && k !== "sub") q.set(k, v);
    q.set("tab", to.tab);
    if (to.sub) q.set("sub", to.sub);
    redirect(`/countries/${id}?${q.toString()}`);
  }
  const { supabase, scope } = await getScope();
  const { data: tc } = await supabase.from("trip_countries").select("trip_id").eq("id", id).maybeSingle();
  if (!tc) notFound();
  const g = await loadGraph(supabase, scope.trips, [tc.trip_id], { days: true, places: true, expenses: true, memories: true, documents: true, entries: true, bookings: true });
  const country = g.countries.find((c) => c.id === id);
  if (!country) notFound();
  const cities = g.cities.filter((c) => c.trip_country_id === id);
  const cityIds = new Set(cities.map((c) => c.id));
  const days = g.days.filter((d) => d.trip_country_id === id);
  const dayIds = new Set(days.map((d) => d.id));
  const passport = latestPassport(g.documents);
  const countryDocuments = g.documents.filter((d) => d.trip_country_id === id || (d.trip_id === tc.trip_id && !d.trip_country_id));
  const tripCountries = g.countries.filter((c) => c.trip_id === tc.trip_id);
  const legsAll = tripLegs({ countries: tripCountries, cities: g.cities, days: g.days, items: g.items, bookings: g.bookings, home: homeOf(scope.settings) });
  const ownLegs = countryLegs(legsAll, id);
  const trip = scope.trips.find((t) => t.id === tc.trip_id);
  const route = tripRoute(tc.trip_id, g.countries, g.cities, scope.settings);
  const [{ data: infoOverride }, attribution, review, rates, food, aiOn] = await Promise.all([
    supabase.from("country_info_overrides").select("*").eq("country_code", country.code).maybeSingle(),
    coverAttribution(supabase, country.cover_path),
    supabase.from("country_reviews").select("*").eq("trip_country_id", id).maybeSingle(),
    getRates(scope.baseCurrency),
    // The Food log's must-try dishes; before 034_food.sql the card says which file to run.
    loadCountryDishes(supabase, country.code).catch(() => ({ missing: true, dishes: [], photos: {} })),
    aiFeatureOn(supabase, "suggestions"),
  ]);
  const legCostRows = legCosts(ownLegs, g.expenses.filter((e) => e.trip_country_id === id), g.bookings, scope.baseCurrency, stopLegPrices(tripCountries), rates);
  const localCode = destinationCurrency(country.code);
  const rate = localCode && localCode !== scope.baseCurrency ? (rates?.rates[localCode] ?? null) : null;
  const home = homeStop(scope.settings);
  const requirement = g.entries.find((e) => e.trip_country_id === id) ?? null;
  const slots = documentSlots({
    documents: g.documents,
    passport,
    tripId: tc.trip_id,
    tripCountryId: id,
    start: trip?.start_date ?? country.arrive_date,
    end: trip?.end_date ?? country.depart_date,
    legs: ownLegs.map((l) => ({ key: l.key, label: legLabel(l), bookingTitle: l.bookingTitle, toName: l.to.name, fromName: l.from.name })),
    bookings: g.bookings.filter((b) => b.trip_id === tc.trip_id),
    entry: requirement,
  });
  return (
    <CountryDetail
      legCosts={legCostRows}
      food={<MustTryCard countryCode={country.code} dishes={food.dishes} photos={food.photos} aiOn={aiOn} missing={food.missing} compact />}
      editContext={{
        tripStart: trip?.start_date ?? null,
        tripEnd: trip?.end_date ?? null,
        others: tripCountries.filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name, arrive_date: c.arrive_date, depart_date: c.depart_date })),
        booking: (country.transport_booking_id && g.bookings.find((b) => b.id === country.transport_booking_id)) || null,
      }}
      mapLegs={mapLegs(ownLegs)}
      legs={route.legs.filter((l) => l.tripCountryId === id)}
      climateStops={climateStopsFor(route.stops, id)}
      infoOverride={infoOverride}
      entry={{
        requirement,
        tripId: country.trip_id,
        countryCode: country.code,
        suggestionsOn: (scope.settings as { visa_suggestions?: boolean } | null)?.visa_suggestions !== false,
        passportCountry: scope.settings?.passport_country ?? null,
        passportExpiry: passport?.expiry_date ?? null,
        documents: g.documents.map((d) => ({ id: d.id, title: d.title, type: d.type, expiry_date: d.expiry_date })),
      }}
      country={country}
      attribution={attribution}
      cities={cities}
      places={g.places.filter((p) => cityIds.has(p.city_id))}
      days={days}
      items={g.items.filter((i) => dayIds.has(i.day_id))}
      expenses={g.expenses.filter((e) => e.trip_country_id === id)}
      memories={g.memories.filter((m) => m.trip_country_id === id)}
      // The passport usually belongs to no trip, but every stay depends on it.
      documents={passport && !countryDocuments.some((d) => d.id === passport.id) ? [passport, ...countryDocuments] : countryDocuments}
      passportId={passport?.id ?? null}
      placeLinks={placeLinks(g.items, g.memories)}
      baseCurrency={scope.baseCurrency}
      fx={rate ? { rate, code: localCode!, approximate: Boolean(rates?.approximate) } : null}
      zones={{
        cities: cities.map((c) => ({ name: c.name, tz: c.timezone })),
        countryTz: countryTimezone(country.code, cities),
        homeTz: home?.tz ?? HOME_CITY.tz,
        homeName: home?.name ?? HOME_CITY.name,
      }}
      slots={slots}
      initialTab={resolveCountryTab(tabParam, subParam)}
      openEdit={sp.edit === "1"}
      budgetCity={typeof sp.city === "string" ? sp.city : null}
      closing={{ available: !review.error, review: review.data, hotels: hotelNames(g.bookings.filter((b) => b.trip_country_id === id), g.places.filter((p) => cityIds.has(p.city_id))) }}
    />
  );
}
