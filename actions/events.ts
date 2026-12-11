"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail, isMissingSchema, must, ok, refreshAll } from "@/actions/_util";
import { addStop, updateStop } from "@/actions/itinerary";
import { readPrefs } from "@/lib/prefs";
import { todayIso, shiftIso } from "@/lib/dates";
import { EVENT_CATEGORIES, EVENT_STATUSES, hhmm } from "@/lib/events/model";
import { findAiEvents, searchTicketmaster, syncTripHolidays, toEventView, type TicketmasterResult } from "@/lib/server/events";
import { MIGRATION_031 } from "@/lib/server/inspiration";
import type { ActionResult } from "@/lib/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") });
const time = z
  .string()
  .regex(/^\d{2}:\d{2}$/, { error: () => tr("validation.timeFormat") })
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const eventSchema = z
  .object({
    title: z.string().trim().min(1, { error: () => tr("errors.server.events.giveTheEventATitle") }).max(200),
    category: z.enum(EVENT_CATEGORIES).default("other"),
    startDate: date,
    endDate: date.nullish().or(z.literal("")).transform((v) => v || null),
    startTime: time,
    endTime: time,
    cityId: z.uuid().nullish().transform((v) => v ?? null),
    tripId: z.uuid().nullish().transform((v) => v ?? null),
    countryCode: z.string().regex(/^[A-Za-z]{2}$/).nullish().transform((v) => v?.toUpperCase() ?? null),
    venue: text(200),
    placeId: z.uuid().nullish().transform((v) => v ?? null),
    url: text(2000).refine((v) => !v || /^https?:\/\//i.test(v), { error: () => tr("validation.linkProtocol") }),
    price: z.number().min(0).max(1_000_000).nullish().transform((v) => v ?? null),
    currency: z.string().regex(/^[A-Za-z]{3}$/).nullish().or(z.literal("")).transform((v) => (v ? v.toUpperCase() : null)),
    notes: text(5000),
  })
  .refine((e) => !e.endDate || e.endDate >= e.startDate, { message: "The end can't be before the start", path: ["endDate"] });
export type EventInput = z.input<typeof eventSchema>;

/** A city's trip and country, so an event saved for a city shows on that trip too. */
async function placeFor(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], cityId: string | null) {
  if (!cityId) return null;
  const { data } = await supabase.from("cities").select("trip_countries!inner(trip_id, country_code)").eq("id", cityId).single();
  return (data?.trip_countries as unknown as { trip_id: string; country_code: string } | undefined) ?? null;
}

function rowOf(e: z.infer<typeof eventSchema>, where: { trip_id: string; country_code: string } | null) {
  return {
    title: e.title,
    category: e.category,
    start_date: e.startDate,
    end_date: e.endDate,
    start_time: e.startTime,
    end_time: e.endTime,
    city_id: e.cityId,
    trip_id: where?.trip_id ?? e.tripId,
    country_code: where?.country_code ?? e.countryCode,
    venue: e.venue,
    place_id: e.placeId,
    url: e.url,
    price: e.price,
    currency: e.currency,
    notes: e.notes,
  };
}

/** "Add event": my own event, saved as Interested. */
export async function createEvent(input: EventInput): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const e = eventSchema.parse(input);
    const res = await supabase.from("events").insert({ ...rowOf(e, await placeFor(supabase, e.cityId)), source: "manual", status: "interested" }).select("id").single();
    if (res.error) throw new Error(isMissingSchema(res.error) ? MIGRATION_031() : res.error.message);
    refreshAll();
    return ok({ id: res.data.id });
  } catch (e) {
    return fail(e);
  }
}

export async function updateEvent(id: string, input: EventInput): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const e = eventSchema.parse(input);
    must(await supabase.from("events").update(rowOf(e, await placeFor(supabase, e.cityId))).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function setEventStatus(id: string, status: (typeof EVENT_STATUSES)[number]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("events").update({ status: z.enum(EVENT_STATUSES).parse(status) }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("events").delete().eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** "Find events": Ticketmaster near the city during the stay (at most every 12 hours per city and dates). */
export async function findTicketmasterEvents(cityId: string): Promise<ActionResult<TicketmasterResult>> {
  try {
    const { supabase, user } = await requireUser();
    const res = await searchTicketmaster(supabase, user.id, z.uuid().parse(cityId));
    refreshAll();
    return ok(res);
  } catch (e) {
    return fail(e);
  }
}

/** "Find events with AI" (web search must be on in Settings → AI). Results are "AI · unverified". */
export async function findEventsWithAi(cityId: string): Promise<ActionResult<{ added: number; skipped: number }>> {
  try {
    const { supabase, user } = await requireUser();
    const res = await findAiEvents(supabase, user.id, z.uuid().parse(cityId));
    refreshAll();
    return ok(res);
  } catch (e) {
    return fail(e);
  }
}

/** Looks the trip's public holidays up again now (otherwise they follow the trip's dates on their own). */
export async function refreshHolidays(tripId: string): Promise<ActionResult<{ unsupported: string[]; unreachable: boolean }>> {
  try {
    const { supabase, user } = await requireUser();
    const res = await syncTripHolidays(supabase, user.id, z.uuid().parse(tripId), { force: true });
    refreshAll();
    return ok(res);
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------------------------ itinerary and booking */

export type DayOption = { id: string; label: string; date: string | null; cityName: string | null };

/**
 * The proposal for "Add to itinerary": the trip's days the event falls on (its city's first), with the event's
 * time and a duration. Nothing is saved until addEventToItinerary.
 */
export async function eventItineraryProposal(eventId: string): Promise<ActionResult<{ days: DayOption[]; dayId: string | null; startTime: string | null; durationMinutes: number }>> {
  try {
    const { supabase } = await requireUser();
    const ev = toEventView(must(await supabase.from("events").select("*").eq("id", z.uuid().parse(eventId)).single()) as never);
    if (!ev.tripId) return ok({ days: [], dayId: null, startTime: hhmm(ev.startTime), durationMinutes: 120 });
    const { data } = await supabase.from("itinerary_days").select("id, day_number, date, city_id, cities(name), trip_countries!inner(trip_id)").eq("trip_countries.trip_id", ev.tripId).order("date");
    const rows = (data ?? []) as unknown as { id: string; day_number: number; date: string | null; city_id: string | null; cities: { name: string } | null }[];
    const end = ev.endDate ?? ev.startDate;
    const days = rows
      .filter((d) => d.date && d.date >= ev.startDate && d.date <= end)
      .sort((a, b) => Number(b.city_id === ev.cityId) - Number(a.city_id === ev.cityId) || (a.date ?? "").localeCompare(b.date ?? ""))
      .map((d) => ({ id: d.id, label: `Day ${d.day_number}`, date: d.date, cityName: d.cities?.name ?? null }));
    const start = hhmm(ev.startTime);
    const duration = ev.startTime && ev.endTime && ev.endTime > ev.startTime ? (Number(ev.endTime.slice(0, 2)) * 60 + Number(ev.endTime.slice(3, 5))) - (Number(ev.startTime.slice(0, 2)) * 60 + Number(ev.startTime.slice(3, 5))) : 120;
    return ok({ days, dayId: days[0]?.id ?? null, startTime: start, durationMinutes: Math.max(15, Math.min(1440, duration)) });
  } catch (e) {
    return fail(e);
  }
}

const placementSchema = z.object({ dayId: z.uuid({ error: () => tr("errors.server.events.pickADay") }), startTime: time, durationMinutes: z.number().int().min(5).max(1440) });

/** Confirms the proposal: a stop on the day, linked to the event, which becomes Going. */
export async function addEventToItinerary(eventId: string, input: z.input<typeof placementSchema>): Promise<ActionResult<{ itemId: string }>> {
  try {
    const { supabase } = await requireUser();
    const p = placementSchema.parse(input);
    const ev = toEventView(must(await supabase.from("events").select("*").eq("id", z.uuid().parse(eventId)).single()) as never);
    if (ev.itineraryItemId) throw new Error(tr("errors.server.events.thisEventIsAlreadyOn"));
    let end: string | null = null;
    if (p.startTime) {
      const m = Number(p.startTime.slice(0, 2)) * 60 + Number(p.startTime.slice(3, 5)) + p.durationMinutes;
      end = m < 24 * 60 ? `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` : null;
    }
    const notes = [ev.venue, ev.url].filter(Boolean).join("\n") || null;
    const stop = await addStop(p.dayId, { title: ev.title, type: "activity", start_time: p.startTime ?? "", end_time: end ?? "", place_id: ev.placeId, notes });
    if (!stop.ok) throw new Error(stop.error);
    // The length is a planner field (021); a stop still saves without it.
    await updateStop(stop.data.id, {}, { duration_minutes: p.durationMinutes });
    must(await supabase.from("events").update({ itinerary_item_id: stop.data.id, status: ev.status === "booked" ? "booked" : "going" }).eq("id", ev.id));
    refreshAll();
    return ok({ itemId: stop.data.id });
  } catch (e) {
    return fail(e);
  }
}

/** "Create booking" for an event that needs a ticket: a Tour booking prefilled from the event, linked both ways. */
export async function createEventBooking(eventId: string): Promise<ActionResult<{ bookingId: string; created: boolean }>> {
  try {
    const { supabase } = await requireUser();
    const ev = toEventView(must(await supabase.from("events").select("*").eq("id", z.uuid().parse(eventId)).single()) as never);
    if (ev.bookingId) return ok({ bookingId: ev.bookingId, created: false });
    if (!ev.tripId) throw new Error(tr("errors.server.events.linkTheEventToA"));
    const tc = ev.cityId ? await supabase.from("cities").select("trip_country_id").eq("id", ev.cityId).single() : null;
    const day = ev.itineraryItemId ? await supabase.from("itinerary_items").select("day_id").eq("id", ev.itineraryItemId).maybeSingle() : null;
    const row = {
      trip_id: ev.tripId,
      trip_country_id: tc?.data?.trip_country_id ?? null,
      city_id: ev.cityId,
      type: "tour",
      title: ev.title,
      from_label: ev.venue,
      start_at: `${ev.startDate}T${hhmm(ev.startTime) ?? "00:00"}`,
      cost: ev.price,
      currency: ev.currency,
      status: "booked",
    };
    let res = await supabase.from("bookings").insert({ ...row, place_id: ev.placeId, day_id: day?.data?.day_id ?? null, start_tz: ev.tz, notes: ev.url } as never).select("id").single();
    if (res.error && isMissingSchema(res.error)) res = await supabase.from("bookings").insert(row as never).select("id").single();
    const booking = must(res);
    must(await supabase.from("events").update({ booking_id: booking.id, status: "booked" }).eq("id", ev.id));
    refreshAll();
    return ok({ bookingId: booking.id, created: true });
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------------------------ reminders */

export type EventReminderRow = { id: string; title: string; startDate: string; startTime: string | null; tz: string | null; cityName: string | null; href: string };

/** Going and booked events from yesterday to 2 days ahead, for browser reminders. Empty when Event reminders are off. */
export async function dueEventReminders(): Promise<ActionResult<EventReminderRow[]>> {
  try {
    const { supabase } = await requireUser();
    const { data: settings } = await supabase.from("settings").select("prefs").maybeSingle();
    if (readPrefs((settings as { prefs?: unknown } | null)?.prefs).notify.event_reminders.on === false) return ok([]);
    const today = todayIso();
    const { data, error } = await supabase.from("events").select("id, title, start_date, start_time, tz, trip_id, cities(name)").in("status", ["going", "booked"]).gte("start_date", shiftIso(today, -1)).lte("start_date", shiftIso(today, 2));
    if (error) return ok([]);
    return ok(
      ((data ?? []) as unknown as { id: string; title: string; start_date: string; start_time: string | null; tz: string | null; trip_id: string | null; cities: { name: string } | null }[]).map((e) => ({
        id: e.id,
        title: e.title,
        startDate: e.start_date,
        startTime: hhmm(e.start_time),
        tz: e.tz,
        cityName: e.cities?.name ?? null,
        href: e.trip_id ? `/trips/${e.trip_id}?tab=events` : "/events",
      })),
    );
  } catch (e) {
    return fail(e);
  }
}
