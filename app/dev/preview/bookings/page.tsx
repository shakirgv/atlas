import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import type { Workspace } from "@/components/shell/workspace";
import { BookingsView } from "@/components/bookings/bookings-view";
import { upcomingCheckIns } from "@/lib/booking-alerts";
import { bookingGaps } from "@/lib/booking-gaps";
import { liveBookings } from "@/lib/booking-model";
import { buildBookingViews } from "@/lib/booking-view";
import type { FxRates } from "@/lib/money";
import { buildStops } from "@/lib/route";
import { airportForCity } from "@/lib/server/airports";
import { placeContext } from "@/lib/server/booking-context";
import { tripDates } from "@/lib/trip-checks";
import { homeOf, tripLegs } from "@/lib/trip-route";
import type { Booking } from "@/lib/types";
import { countryOptions, graphFor, SMALL } from "../trips/fixtures";

export const metadata: Metadata = { title: "Preview: bookings" };

const SETTINGS = { user_id: "u", display_name: "Preview", base_currency: "AZN", theme: "system", home_city: "Baku", home_lat: 40.4, home_lng: 49.87, home_timezone: "Asia/Baku", passport_country: "AZ", lock_timeout_minutes: 5, created_at: "2026-01-01" };

/** A fixed rate table, so the preview needs no network: RUB per AZN. */
const RATES: FxRates = { base: "AZN", rates: { AZN: 1, RUB: 53.85, USD: 0.588, EUR: 0.54 }, updatedAt: "Thu, 10 Dec 2026 00:00:01 +0000", stale: false };

const iso = (d: Date) => `${d.toISOString().slice(0, 10)}T${d.toISOString().slice(11, 16)}:00+00:00`;

/**
 * Development-only: the Bookings page with Russia Winter 2027.
 * Seven bookings: the Baku → Moscow flight (zones guessed), a Moscow hotel (pay at property, free
 * cancellation ending soon), the Sapsan, a St. Petersburg hotel (deposit, cancellation over), a night
 * train that crosses midnight, a Kazan hotel and a cancelled one. Kazan → Baku has no booking.
 */
export default async function BookingsPreviewPage({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { empty } = await searchParams;
  const g = graphFor(SMALL);
  const [moscow, spb, kazan] = g.cities;
  const now = new Date();
  const soon = iso(new Date(now.getTime() + 2 * 86_400_000));
  const past = iso(new Date(now.getTime() - 86_400_000));

  const row = (id: string, patch: Record<string, unknown>) =>
    ({
      user_id: "u",
      created_at: "2026-10-01T00:00:00Z",
      id: `bk-${id}`,
      trip_id: SMALL.id,
      trip_country_id: null,
      city_id: null,
      document_id: null,
      from_label: null,
      to_label: null,
      end_at: null,
      cost: null,
      currency: "AZN",
      status: "booked",
      confirmation_no: null,
      start_tz: null,
      end_tz: null,
      tz_guessed: false,
      from_city: null,
      payment_status: "paid",
      amount_paid: null,
      payment_due: null,
      free_cancel_until: null,
      notes: null,
      details: {},
      ...patch,
    }) as unknown as Booking;

  const bookings: Booking[] = empty
    ? []
    : [
        row("flight", {
          type: "flight",
          title: "AZAL J2 8015",
          from_label: "GYD · Heydar Aliyev Intl",
          to_label: "VKO · Vnukovo",
          start_at: "2027-02-11T08:05:00+00:00",
          end_at: "2027-02-11T10:30:00+00:00",
          confirmation_no: "QX4H8T",
          cost: 520,
          details: { carrier: "AZAL", number: "J2 8015", from: { code: "GYD" }, to: { code: "VKO" }, seat: "14C", baggage: "1 × 23 kg" },
        }),
        row("moscow", {
          type: "hotel",
          title: "Hotel Metropol",
          to_label: "Teatralny Proyezd 2, Moscow",
          start_at: "2027-02-11T14:00:00+00:00",
          end_at: "2027-02-14T12:00:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          city_id: moscow?.id ?? null,
          confirmation_no: "MET-55821",
          cost: 28000,
          currency: "RUB",
          payment_status: "pay_at_property",
          free_cancel_until: soon,
          details: { breakfast: true, room_type: "Double room", guests: 2 },
        }),
        row("sapsan", {
          type: "train",
          title: "Sapsan 752A",
          from_label: "Leningradsky station",
          to_label: "Moskovsky station",
          start_at: "2027-02-14T13:30:00+00:00",
          end_at: "2027-02-14T17:25:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          from_city: "Moscow",
          confirmation_no: "71234567890123",
          cost: 6400,
          currency: "RUB",
          details: { carrier: "Sapsan", number: "752A", car_no: "07", seat: "23" },
        }),
        row("spb", {
          type: "hotel",
          title: "Hotel Astoria",
          to_label: "Bolshaya Morskaya 39, St. Petersburg",
          start_at: "2027-02-14T15:00:00+00:00",
          end_at: "2027-02-17T12:00:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          city_id: spb?.id ?? null,
          confirmation_no: "AST-9912",
          cost: 36000,
          currency: "RUB",
          payment_status: "deposit",
          amount_paid: 12000,
          payment_due: "2027-02-14",
          free_cancel_until: past,
        }),
        row("night-train", {
          type: "train",
          title: "Firmenny 054A",
          from_label: "Moskovsky station",
          to_label: "Kazan Passenger station",
          start_at: "2027-02-17T21:40:00+00:00",
          end_at: "2027-02-18T15:55:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          from_city: "St. Petersburg",
          confirmation_no: "75550012345678",
          cost: 9800,
          currency: "RUB",
          details: { carrier: "Firmenny", number: "054A", car_no: "05", seat: "12" },
        }),
        row("kazan", {
          type: "apartment",
          title: "Kremlin View Apartment",
          to_label: "Kremlyovskaya 15, Kazan",
          start_at: "2027-02-18T16:00:00+00:00",
          end_at: "2027-02-20T11:00:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          city_id: kazan?.id ?? null,
          confirmation_no: "HM4KZ2",
          cost: 11000,
          currency: "RUB",
          payment_status: "not_paid",
          status: "pending",
        }),
        row("kazan-cancelled", {
          type: "hotel",
          title: "Kazan Palace",
          to_label: "Kazan",
          start_at: "2027-02-18T14:00:00+00:00",
          end_at: "2027-02-20T12:00:00+00:00",
          start_tz: "Europe/Moscow",
          end_tz: "Europe/Moscow",
          city_id: kazan?.id ?? null,
          confirmation_no: "KP-2231",
          cost: 21000,
          currency: "RUB",
          status: "cancelled",
          payment_status: "not_paid",
        }),
      ];

  const ctx = placeContext({ countries: g.countries, cities: g.cities, days: g.days, settings: SETTINGS as never });
  const views = buildBookingViews({
    bookings,
    ctx,
    legNote: (cityId) => (cityId === moscow?.id ? "~2.5h by plane" : null),
    documents: [],
    attachments: new Map(),
    rates: RATES,
    baseCurrency: "AZN",
  });

  const live = liveBookings(bookings);
  const legs = tripLegs({ countries: g.countries, cities: g.cities, days: g.days, items: g.items, bookings: live, home: homeOf(SETTINGS as never) });
  const stops = buildStops(g.countries, g.cities).map((s) => ({ key: s.key, name: s.name, tripCountryId: s.tripCountryId, arrive: s.arrive, depart: s.depart }));
  const span = tripDates(SMALL, g.countries);
  const gaps = bookingGaps({ tripId: SMALL.id, legs, stops, bookings: live, airportCode: airportForCity });
  const plan = { tripId: SMALL.id, title: SMALL.title, start: span.departure ?? SMALL.start_date!, end: span.end ?? SMALL.end_date!, gaps };
  const checkIns = upcomingCheckIns(views.map((v) => ({ booking: v.booking, zones: v.zones, city: v.place.city })), now);

  const workspace: Workspace = {
    userId: "u",
    email: null,
    settings: SETTINGS as Workspace["settings"],
    baseCurrency: "AZN",
    displayName: "Preview",
    trips: [{ id: SMALL.id, title: SMALL.title, status: SMALL.status, start_date: SMALL.start_date, end_date: SMALL.end_date, is_sample: false }],
    activeTripId: SMALL.id,
    isAll: false,
    countries: countryOptions(g),
    cities: g.cities.map((c) => ({ id: c.id, trip_country_id: c.trip_country_id, name: c.name })) as Workspace["cities"],
    vault: { hasPin: false, unlocked: false, pinLength: null, lockedUntil: null },
    sharingEnabled: false,
  };

  return (
    <AppShell sidebarCollapsed={false} workspace={workspace}>
      <BookingsView views={views} documents={[]} docRows={[]} baseCurrency="AZN" plan={plan} checkIns={checkIns} missingTable={false} />
    </AppShell>
  );
}
