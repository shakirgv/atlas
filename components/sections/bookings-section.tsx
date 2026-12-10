import { loadGraph } from "@/lib/data";
import type { getScope } from "@/lib/scope";
import { getRates } from "@/lib/fx";
import { buildBookingViews } from "@/lib/booking-view";
import { bookingGaps } from "@/lib/booking-gaps";
import { liveBookings } from "@/lib/booking-model";
import { buildStops } from "@/lib/route";
import { tripDates } from "@/lib/trip-checks";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { airportForCity } from "@/lib/server/airports";
import { bookingAttachments } from "@/lib/server/booking-attachments";
import { placeContext } from "@/lib/server/booking-context";
import { upcomingCheckIns } from "@/lib/booking-alerts";
import { BookingsView } from "@/components/bookings/bookings-view";

export type SectionContext = Awaited<ReturnType<typeof getScope>> & { tripIds: string[] };

export async function BookingsSection({ supabase, scope, tripIds, tabs, openBooking }: SectionContext & { tabs?: React.ReactNode; openBooking?: string }) {
  const [g, rates, probe] = await Promise.all([
    loadGraph(supabase, scope.trips, tripIds, { bookings: true, documents: true, days: true }),
    getRates(scope.baseCurrency),
    supabase.from("bookings").select("id", { head: true, count: "exact" }).limit(1),
  ]);
  const attachments = await bookingAttachments(supabase, g.bookings.map((b) => b.id));
  const ctx = placeContext({ countries: g.countries, cities: g.cities, days: g.days, settings: scope.settings });
  const cityNote = new Map(g.cities.map((c) => [c.id, c.transport_note]));
  const countryNote = new Map(g.countries.map((c) => [c.id, c.transport_note]));
  const views = buildBookingViews({
    bookings: g.bookings,
    ctx,
    legNote: (cityId, countryId) => (cityId ? cityNote.get(cityId) : null) ?? (countryId ? countryNote.get(countryId) : null) ?? null,
    documents: g.documents,
    attachments,
    rates,
    baseCurrency: scope.baseCurrency,
  });

  // The selected trip's missing bookings and its dates, for the gaps panel and the timeline strip.
  const trip = tripIds.length === 1 ? (scope.trips.find((t) => t.id === tripIds[0]) ?? null) : null;
  let plan: { tripId: string; title: string; start: string; end: string; gaps: ReturnType<typeof bookingGaps> } | null = null;
  if (trip) {
    const countries = g.countries.filter((c) => c.trip_id === trip.id);
    const ids = new Set(countries.map((c) => c.id));
    const cities = g.cities.filter((c) => ids.has(c.trip_country_id));
    const days = g.days.filter((d) => ids.has(d.trip_country_id));
    const dayIds = new Set(days.map((d) => d.id));
    const bookings = liveBookings(g.bookings.filter((b) => b.trip_id === trip.id));
    const legs = tripLegs({ countries, cities, days, items: g.items.filter((i) => dayIds.has(i.day_id)), bookings, home: homeOf(scope.settings) });
    const stops = buildStops(countries, cities).map((s) => ({ key: s.key, name: s.name, tripCountryId: s.tripCountryId, arrive: s.arrive, depart: s.depart }));
    const span = tripDates(trip, countries);
    const gaps = bookingGaps({ tripId: trip.id, legs, stops, bookings, airportCode: airportForCity });
    if (span.departure && span.end) plan = { tripId: trip.id, title: trip.title, start: span.departure, end: span.end, gaps };
    else if (gaps.length || stops.length) plan = { tripId: trip.id, title: trip.title, start: "", end: "", gaps };
  }

  const checkIns = upcomingCheckIns(
    views.map((v) => ({ booking: v.booking, zones: v.zones, city: v.place.city })),
    new Date(),
  );

  return (
    <BookingsView
      views={views}
      documents={g.documents.map((d) => ({ id: d.id, title: d.title, type: d.type, hasFile: Boolean(d.file_path) }))}
      docRows={g.documents}
      baseCurrency={scope.baseCurrency}
      plan={plan}
      checkIns={checkIns}
      missingTable={Boolean(probe.error)}
      tabs={tabs}
      openBooking={openBooking}
    />
  );
}
