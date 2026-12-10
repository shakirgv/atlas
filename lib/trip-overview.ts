/** What the right-hand column of a trip's overview shows. A widget with nothing useful to say is null. Pure. */
import { packingStats } from "@/lib/packing";
import { shiftIso } from "@/lib/dates";
import { bookingDate } from "@/lib/timeline";
import { currentStop, type CountryStop } from "@/lib/route-view";
import type { TripStatus } from "@/lib/types";

/** A packing list is offered from this long before departure, even before it exists. */
const PACKING_SOON_DAYS = 30;

type Booking = { status: string; start_at: string | null };

/** The closest booking still ahead. Times are the local wall-clock times they were entered as. */
export function nextBooking<B extends Booking>(bookings: B[], today: string): B | null {
  return (
    bookings
      .filter((b) => b.status !== "cancelled" && (bookingDate(b.start_at) ?? "") >= today)
      .sort((a, b) => a.start_at!.localeCompare(b.start_at!))[0] ?? null
  );
}

export function budgetWidget({ status, total, expenses }: { status: TripStatus; total: number; expenses: { kind: string; amount_base: number }[] }) {
  const sum = (kind: string) => expenses.filter((e) => e.kind === kind).reduce((s, e) => s + Number(e.amount_base), 0);
  const spent = sum("actual");
  const planned = sum("planned");
  if (status === "dreaming" && !total && !spent && !planned) return null;
  return { total, spent, planned };
}

export function packingWidget({ status, start, today, items }: { status: TripStatus; start: string | null; today: string; items: { packed: boolean; category?: string | null; to_buy?: boolean | null }[] }) {
  if (status === "dreaming" || status === "completed") return null;
  const soon = Boolean(start && start <= shiftIso(today, PACKING_SOON_DAYS));
  if (!items.length && !soon) return null;
  // Things to pack only: "Before you go" tasks are not packed.
  const s = packingStats(items);
  return { packed: s.packed, total: s.total };
}

/** The stop whose weather and money matter next. A finished trip has none. */
export const nextPlace = (stops: CountryStop[], status: TripStatus, today: string) => (status === "completed" ? null : currentStop(stops, today));
