import "server-only";
import airlineRows from "@/data/airlines.openflights.json";
import { airlineByCode, airlineByName, type AirlineRow } from "@/lib/airline-data";
import { serverAirport } from "@/lib/server/airports";
import { flightFromBooking, planBookingSync, uniqueFlights, type FlightLookups, type FlightRow } from "@/lib/flights";
import type { Booking } from "@/lib/types";
import type { ServerSupabase } from "@/lib/supabase/server";

const AIRLINES = airlineRows as unknown as AirlineRow[];

/** The airport and airline datasets, on the server. */
export const serverFlightLookups: FlightLookups = {
  airport: serverAirport,
  airline: (code) => airlineByCode(AIRLINES, code),
  airlineByName: (name) => airlineByName(AIRLINES, name),
};

type Supa = Pick<ServerSupabase, "from">;

const missing = (e: { code?: string } | null | undefined) => ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"].includes(e?.code ?? "");

/**
 * Brings the log in step with the flight bookings: one row per flight booking, matched by booking id, written
 * only when missing or out of date. Covers bookings changed anywhere (the form, the assistant, a date shift).
 * `bookingIds` limits it to those bookings (after a save); without it every flight booking is checked.
 * Returns false when 032_flights.sql hasn't run yet.
 */
export async function syncBookingFlights(supabase: Supa, now: Date, bookingIds?: string[]): Promise<boolean> {
  let bq = supabase.from("bookings").select("*");
  bq = bookingIds ? bq.in("id", bookingIds) : bq.eq("type", "flight");
  let fq = supabase.from("flights").select("*").not("booking_id", "is", null);
  if (bookingIds) fq = fq.in("booking_id", bookingIds);
  const [bookings, rows] = await Promise.all([bq, fq]);
  if (rows.error) {
    if (missing(rows.error)) return false;
    throw new Error(rows.error.message);
  }
  if (bookings.error) throw new Error(bookings.error.message);
  const list = bookings.data as Booking[];
  // Rows whose booking is no longer a flight: load those bookings too, so the plan removes their rows.
  const known = new Set(list.map((b) => b.id));
  const stray = [...new Set((rows.data as FlightRow[]).map((r) => r.booking_id!).filter((id) => !known.has(id)))];
  if (stray.length) {
    const more = await supabase.from("bookings").select("*").in("id", stray.slice(0, 200));
    if (!more.error) list.push(...(more.data as Booking[]));
  }
  const plan = planBookingSync(list, rows.data as FlightRow[], (b) => flightFromBooking(b, null, serverFlightLookups, now));
  if (plan.upserts.length) {
    const stamp = new Date().toISOString();
    const res = await supabase.from("flights").upsert(
      plan.upserts.map((u) => ({ ...u, updated_at: stamp })),
      { onConflict: "booking_id" },
    );
    if (res.error) throw new Error(res.error.message);
  }
  if (plan.remove.length) {
    const res = await supabase.from("flights").delete().in("id", plan.remove);
    if (res.error) throw new Error(res.error.message);
  }
  return true;
}

/**
 * Every flight in the log. `sync` (the default) brings it in step with the bookings first: only with the
 * signed-in user's own client. A share page reads with the owner's id and no sync. `missing` until 032 runs.
 */
export async function loadFlights(supabase: Supa, opts: { sync?: boolean; userId?: string; now?: Date } = {}): Promise<{ missing: boolean; rows: FlightRow[] }> {
  const { sync = true, userId, now = new Date() } = opts;
  if (sync) {
    try {
      if (!(await syncBookingFlights(supabase, now))) return { missing: true, rows: [] };
    } catch (e) {
      // A failed sync must not hide the log: show what is stored.
      console.error("[flights] sync failed", e);
    }
  }
  let q = supabase.from("flights").select("*");
  if (userId) q = q.eq("user_id", userId);
  const res = await q.order("date", { ascending: false });
  if (res.error) {
    if (missing(res.error)) return { missing: true, rows: [] };
    throw new Error(res.error.message);
  }
  return { missing: false, rows: uniqueFlights(res.data as FlightRow[]) };
}
