"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { bookingSchema, type BookingInput, type BookingOutput } from "@/lib/validation";
import { getRates } from "@/lib/fx";
import { rateToBase, round2 } from "@/lib/money";
import { derivePlace, zonesOf } from "@/lib/booking-place";
import { placeContext } from "@/lib/server/booking-context";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fail, isMissingSchema, MIGRATION_022, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult, Booking, BookingType, ExpenseCategory } from "@/lib/types";

const BOOKING_TO_EXPENSE: Record<BookingType, ExpenseCategory> = {
  flight: "flights",
  train: "transport",
  bus: "transport",
  ferry: "transport",
  car: "transport",
  hotel: "accommodation",
  hostel: "accommodation",
  apartment: "accommodation",
  tour: "activities",
  other: "other",
};

/** The trip's countries, cities and days, and home: what filling in the place and zones needs. */
async function contextFor(supabase: ServerSupabase, tripId: string) {
  const [countries, settings] = await Promise.all([
    supabase.from("trip_countries").select("id, country_code").eq("trip_id", tripId),
    supabase.from("settings").select("home_city, home_timezone, home_lat, home_lng, base_currency").maybeSingle(),
  ]);
  const tcIds = (countries.data ?? []).map((c) => c.id);
  const [cities, days] = tcIds.length
    ? await Promise.all([
        supabase.from("cities").select("id, trip_country_id, name, lat, lng, timezone").in("trip_country_id", tcIds),
        supabase.from("itinerary_days").select("date, city_id, trip_country_id").in("trip_country_id", tcIds),
      ])
    : [{ data: [] }, { data: [] }];
  return {
    ctx: placeContext({ countries: countries.data ?? [], cities: cities.data ?? [], days: days.data ?? [], settings: settings.data }),
    baseCurrency: settings.data?.base_currency ?? "USD",
  };
}

const CORE = ["trip_id", "trip_country_id", "city_id", "document_id", "type", "title", "from_label", "to_label", "start_at", "end_at", "confirmation_no", "cost", "currency", "status"] as const;

export type SaveBookingResult = { id: string; needsMigration?: string };

/**
 * Saves a booking. Empty country / city are filled from where it arrives or is; empty zones from the
 * endpoints. Saving clears "zone guessed". Before 022 runs only the original fields are saved, and the
 * result says so.
 */
export async function saveBooking(id: string | null, input: BookingInput): Promise<ActionResult<SaveBookingResult>> {
  try {
    const { supabase } = await requireUser();
    const { add_expense, attachment_ids, ...data } = bookingSchema.parse(input);
    const { ctx, baseCurrency } = await contextFor(supabase, data.trip_id);
    const derived = derivePlace({ ...data, details: data.details ?? {} } as unknown as Booking, ctx);
    const row: Omit<BookingOutput, "add_expense" | "attachment_ids"> = {
      ...data,
      trip_country_id: data.trip_country_id ?? derived.trip_country_id,
      city_id: data.city_id ?? derived.city_id,
      from_city: data.from_city ?? derived.from_city,
    };
    const zones = zonesOf({ ...row, start_tz: data.start_tz ?? null, end_tz: data.end_tz ?? null } as unknown as Booking, ctx);
    const full = {
      ...row,
      start_tz: data.start_tz ?? zones.start,
      end_tz: data.end_tz ?? zones.end,
      tz_guessed: false,
      payment_status: data.payment_status ?? "not_paid",
      details: data.details ?? {},
      document_id: data.document_id ?? attachment_ids?.[0] ?? null,
    };
    const core = Object.fromEntries(CORE.map((k) => [k, full[k]])) as Pick<typeof full, (typeof CORE)[number]>;

    let bookingId = id ? z.uuid().parse(id) : null;
    let needsMigration: string | undefined;
    const write = async (values: typeof full | typeof core) =>
      bookingId ? supabase.from("bookings").update(values as never).eq("id", bookingId).select("id").single() : supabase.from("bookings").insert(values as never).select("id").single();
    let res = await write(full);
    if (res.error && isMissingSchema(res.error)) {
      res = await write(core);
      needsMigration = MIGRATION_022;
    }
    bookingId = must(res).id;

    if (attachment_ids && !needsMigration) {
      const links = await supabase.from("booking_documents").select("document_id").eq("booking_id", bookingId);
      if (!links.error) {
        const had = new Set(links.data.map((l) => l.document_id));
        const want = new Set(attachment_ids);
        const add = attachment_ids.filter((d) => !had.has(d));
        const drop = [...had].filter((d) => !want.has(d));
        if (add.length) must(await supabase.from("booking_documents").insert(add.map((document_id) => ({ booking_id: bookingId!, document_id }))));
        if (drop.length) must(await supabase.from("booking_documents").delete().eq("booking_id", bookingId).in("document_id", drop));
      } else if (!isMissingSchema(links.error)) throw new Error(links.error.message);
    }

    if (add_expense && data.cost && data.cost > 0) {
      const currency = data.currency ?? baseCurrency;
      const rates = currency === baseCurrency ? null : await getRates(baseCurrency);
      const fx = currency === baseCurrency ? 1 : (rateToBase(rates, currency) ?? 1);
      must(
        await supabase.from("expenses").insert({
          trip_id: data.trip_id,
          trip_country_id: full.trip_country_id,
          city_id: full.city_id,
          date: (data.start_at ?? new Date().toISOString()).slice(0, 10),
          title: data.title,
          category: BOOKING_TO_EXPENSE[data.type],
          kind: "planned",
          amount: round2(data.cost),
          currency,
          fx_rate: fx,
          amount_base: round2(data.cost * fx),
          notes: data.confirmation_no ? `Booking ${data.confirmation_no}` : null,
        }),
      );
    }
    refreshAll();
    return ok({ id: bookingId, needsMigration });
  } catch (e) {
    return fail(e);
  }
}

export async function deleteBooking(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("bookings").delete().eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
