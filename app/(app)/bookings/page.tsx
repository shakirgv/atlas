import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { BookingsSection } from "@/components/sections/bookings-section";
import { FlightsSection } from "@/components/sections/flights-section";
import { BookingsTabs } from "@/components/bookings/bookings-tabs";

export const metadata: Metadata = { get title() { return tr("common.bookings"); } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const [ctx, sp] = await Promise.all([getScope(), searchParams]);
  if (one(sp.tab) === "flights") return <FlightsSection {...ctx} tripIds={ctx.scope.tripIds} tabs={<BookingsTabs active="flights" />} now={one(sp.now)} />;
  return <BookingsSection {...ctx} tripIds={ctx.scope.tripIds} tabs={<BookingsTabs active="bookings" />} openBooking={one(sp.booking)} />;
}
