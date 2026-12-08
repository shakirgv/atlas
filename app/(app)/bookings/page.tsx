import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { BookingsSection } from "@/components/sections/bookings-section";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage() {
  const ctx = await getScope();
  return <BookingsSection {...ctx} tripIds={ctx.scope.tripIds} />;
}
