"use server";
import { selectInBatches } from "@/lib/in-batches";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { ServerSupabase } from "@/lib/supabase/server";
import { daySchema, stopPlanSchema, stopSchema, type StopInput, type StopPlanInput } from "@/lib/validation";
import { datesInRange, shiftIso } from "@/lib/dates";
import { MAX_GENERATED_DAYS, planMissingDays } from "@/lib/itinerary-days";
import { syncPlaceStatuses } from "@/lib/server/place-status";
import { defaultSlot } from "@/lib/city-page";
import { addMinutes, stopTypeForPlace } from "@/lib/place-list";
import { defaultVisitMinutes } from "@/lib/place-visit";
import { fail, isMissingSchema, MIGRATION_021, must, mustMaybe, ok, refreshAll } from "@/actions/_util";
import { PLACE_CATEGORIES, type ActionResult, type Update, type City, type ItineraryDay, type PlaceCategory, type StopType } from "@/lib/types";

/** Saved: and when the planner fields could not be, because 021_itinerary_planning.sql has not run yet. */
type Saved = { needsMigration?: string };

/**
 * Writes a stop's own fields and its planner fields together. Before 021 (or 020 for the length) the planner
 * fields can't be stored: the rest is saved and the caller is told which SQL file to run.
 */
async function writeStop(supabase: ServerSupabase, id: string, base: Update<"itinerary_items">, plan: Partial<StopPlanInput>): Promise<Saved> {
  const extra = stopPlanSchema.partial().parse(plan);
  const hasExtra = Object.keys(extra).length > 0;
  if (!hasExtra) {
    if (Object.keys(base).length) must(await supabase.from("itinerary_items").update(base).eq("id", id));
    return {};
  }
  const res = await supabase.from("itinerary_items").update({ ...base, ...extra }).eq("id", id);
  if (!res.error) return {};
  if (!isMissingSchema(res.error)) throw new Error(res.error.message);
  if (Object.keys(base).length) must(await supabase.from("itinerary_items").update(base).eq("id", id));
  return { needsMigration: MIGRATION_021 };
}

function cityForDate(cities: City[], date: string | null): string | null {
  if (!cities.length) return null;
  if (date) {
    const hit = cities.find((c) => c.arrive_date && c.depart_date && c.arrive_date <= date && date <= c.depart_date);
    if (hit) return hit.id;
  }
  return cities.length === 1 ? cities[0]!.id : null;
}

/** Assign final day numbers without tripping the (trip_country_id, day_number) unique constraint. */
async function renumber(supabase: ServerSupabase, days: { id: string; day_number: number; date?: string | null }[]) {
  await Promise.all(days.map((d, i) => supabase.from("itinerary_days").update({ day_number: -1000 - i }).eq("id", d.id)));
  for (const d of days) {
    const patch: { day_number: number; date?: string | null } = { day_number: d.day_number };
    if (d.date !== undefined) patch.date = d.date;
    must(await supabase.from("itinerary_days").update(patch).eq("id", d.id));
  }
}

/**
 * Create the days a stay is missing (or `blankCount` blank days without dates).
 * Days that already exist keep their date, title, notes and stops, and none is ever deleted. See `planMissingDays`.
 */
export async function generateDays(tripCountryId: string, blankCount?: number): Promise<ActionResult<{ created: number }>> {
  try {
    const { supabase } = await requireUser();
    const tcid = z.uuid().parse(tripCountryId);
    const tc = must(await supabase.from("trip_countries").select("*").eq("id", tcid).single());
    const cities = must(await supabase.from("cities").select("*").eq("trip_country_id", tcid).order("order_index"));
    const days = must(await supabase.from("itinerary_days").select("*").eq("trip_country_id", tcid).order("day_number"));
    const dayIds = days.map((d) => d.id);
    const items = dayIds.length ? must(await selectInBatches<{ day_id: string }>(dayIds, (ids) => supabase.from("itinerary_items").select("day_id").in("day_id", ids))) : [];
    const withItems = new Set(items.map((i) => i.day_id));
    const hasContent = (d: ItineraryDay) => Boolean(d.title || d.notes || withItems.has(d.id));

    if (!tc.arrive_date || !tc.depart_date) {
      const n = z.number().int().min(1).max(60).parse(blankCount ?? 3);
      const start = days.reduce((m, d) => Math.max(m, d.day_number), 0) + 1;
      const rows = Array.from({ length: n }, (_, i) => ({
        trip_country_id: tcid,
        day_number: start + i,
        date: null,
        city_id: cities.length === 1 ? cities[0]!.id : null,
      }));
      must(await supabase.from("itinerary_days").insert(rows));
      refreshAll();
      return ok({ created: n });
    }

    const dates = datesInRange(tc.arrive_date, tc.depart_date);
    if (dates.length > MAX_GENERATED_DAYS) throw new Error(`That date range is too long (max ${MAX_GENERATED_DAYS} days).`);
    const plan = planMissingDays(dates, days, hasContent);
    if (plan.renumber.length) await renumber(supabase, plan.renumber);
    if (plan.insert.length) {
      must(
        await supabase.from("itinerary_days").insert(
          plan.insert.map((r) => ({ trip_country_id: tcid, day_number: r.day_number, date: r.date, city_id: cityForDate(cities, r.date) })),
        ),
      );
    }
    // A city added since the days were generated reaches the empty ones. A day with a plan keeps what it has.
    const dated = new Map(plan.renumber.map((r) => [r.id, r.date]));
    for (const d of days) {
      const date = dated.get(d.id) ?? d.date;
      if (d.city_id || !date || hasContent(d)) continue;
      const cid = cityForDate(cities, date);
      if (cid) must(await supabase.from("itinerary_days").update({ city_id: cid }).eq("id", d.id));
    }
    refreshAll();
    return ok({ created: plan.created });
  } catch (e) {
    return fail(e);
  }
}

export async function updateDay(id: string, input: z.input<typeof daySchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = daySchema.partial().parse(input);
    const res = await supabase.from("itinerary_days").update(data).eq("id", z.uuid().parse(id));
    if (res.error && isMissingSchema(res.error) && ("both_cities" in data || "auto_time" in data)) return fail(new Error(MIGRATION_021));
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * Where a new stop goes in its day: before the first stop that starts later, so a timed stop lands in time order.
 * The stops after it move down one. Without a time it goes last.
 */
async function slotFor(supabase: ServerSupabase, dayId: string, startTime: string | null): Promise<number> {
  const rows = must(await supabase.from("itinerary_items").select("id, start_time, order_index").eq("day_id", dayId).order("order_index"));
  const last = rows.at(-1)?.order_index ?? -1;
  if (!startTime) return last + 1;
  const at = rows.findIndex((r) => r.start_time && r.start_time.slice(0, 5) > startTime.slice(0, 5));
  if (at < 0) return last + 1;
  const index = rows[at]!.order_index;
  await Promise.all(rows.slice(at).map((r) => supabase.from("itinerary_items").update({ order_index: r.order_index + 1 }).eq("id", r.id)));
  return index;
}

export async function addStop(dayId: string, input: StopInput): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(dayId);
    const data = stopSchema.parse(input);
    const order_index = await slotFor(supabase, did, data.start_time);
    const row = must(
      await supabase
        .from("itinerary_items")
        .insert({ ...data, day_id: did, order_index })
        .select("id")
        .single(),
    );
    await syncPlaceStatuses(supabase, [data.place_id]);
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}

export async function updateStop(id: string, input: Partial<StopInput>, plan: Partial<StopPlanInput> = {}): Promise<ActionResult<Saved>> {
  try {
    const { supabase } = await requireUser();
    const data = stopSchema.partial().parse(input);
    const sid = z.uuid().parse(id);
    const before = "place_id" in data ? must(await supabase.from("itinerary_items").select("place_id").eq("id", sid).single()).place_id : null;
    const saved = await writeStop(supabase, sid, data, plan);
    if ("place_id" in data) await syncPlaceStatuses(supabase, [before, data.place_id]);
    refreshAll();
    return ok(saved);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Links stops to the bookings they describe, so the planner shows one row for both from now on. Nothing is deleted.
 * Before 021 there is nowhere to keep the link: the planner goes on matching them each time instead.
 */
export async function linkStopsToBookings(pairs: { stopId: string; bookingId: string }[]): Promise<ActionResult<Saved>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.object({ stopId: z.uuid(), bookingId: z.uuid() })).max(200).parse(pairs);
    for (const p of list) {
      const res = await supabase.from("itinerary_items").update({ booking_id: p.bookingId }).eq("id", p.stopId).is("booking_id", null);
      if (res.error && isMissingSchema(res.error)) return ok({ needsMigration: MIGRATION_021 });
      must(res);
    }
    if (list.length) refreshAll();
    return ok({});
  } catch (e) {
    return fail(e);
  }
}

const poiSchema = z.object({
  name: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: z.enum(PLACE_CATEGORIES),
  address: z.string().trim().max(300).nullish(),
  opening_hours: z.string().trim().max(300).nullish(),
  phone: z.string().trim().max(60).nullish(),
  url: z.string().trim().max(500).nullish(),
});

/**
 * "Add location": a point of interest found on the map becomes a place in the day's city (or an existing place
 * with the same name there is reused) and the stop is linked to it.
 */
export async function locateStop(stopId: string, poi: z.input<typeof poiSchema>): Promise<ActionResult<{ placeId: string }>> {
  try {
    const { supabase } = await requireUser();
    const sid = z.uuid().parse(stopId);
    const p = poiSchema.parse(poi);
    const stop = must(await supabase.from("itinerary_items").select("id, day_id, place_id").eq("id", sid).single());
    const day = must(await supabase.from("itinerary_days").select("city_id, trip_country_id").eq("id", stop.day_id).single());
    let cityId = day.city_id;
    if (!cityId) {
      const first = must(await supabase.from("cities").select("id").eq("trip_country_id", day.trip_country_id).order("order_index").limit(1));
      cityId = first[0]?.id ?? null;
    }
    if (!cityId) throw new Error("Add a city to this country first, then try again.");
    const same = must(await supabase.from("places").select("id, lat, lng").eq("city_id", cityId).ilike("name", p.name).limit(1))[0];
    let placeId = same?.id;
    if (same && (same.lat == null || same.lng == null)) must(await supabase.from("places").update({ lat: p.lat, lng: p.lng, address: p.address ?? null }).eq("id", same.id));
    if (!placeId) {
      const base = { city_id: cityId, name: p.name, category: p.category, status: "planned", lat: p.lat, lng: p.lng, address: p.address ?? null, opening_hours: p.opening_hours ?? null, url: p.url ?? null };
      let res = await supabase.from("places").insert({ ...base, phone: p.phone ?? null }).select("id").single();
      if (res.error && isMissingSchema(res.error)) res = await supabase.from("places").insert(base).select("id").single();
      placeId = must(res).id;
    }
    must(await supabase.from("itinerary_items").update({ place_id: placeId }).eq("id", sid));
    await syncPlaceStatuses(supabase, [stop.place_id, placeId]);
    refreshAll();
    return ok({ placeId });
  } catch (e) {
    return fail(e);
  }
}

/**
 * A place dropped on a day (or on a position inside it): a new stop at the day's next free slot, lasting the
 * place's usual visit. Returns the stop so the drop can be undone.
 */
export async function addPlaceToDay(placeId: string, dayId: string, index: number | null = null): Promise<ActionResult<{ id: string; time: string }>> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(placeId);
    const did = z.uuid().parse(dayId);
    const at = z.number().int().min(0).max(500).nullable().parse(index);
    const place = must(await supabase.from("places").select("*").eq("id", pid).single());
    const rows = must(await supabase.from("itinerary_items").select("id, start_time, end_time, order_index").eq("day_id", did).order("order_index"));
    // Dropped between two stops: it starts when the one before it ends. Else after the day's last stop.
    const before = at === null ? rows : rows.slice(0, at);
    const time = defaultSlot(before.length ? before : []);
    const minutes = place.visit_minutes ?? defaultVisitMinutes(place.category) ?? 60;
    let order_index = (rows.at(-1)?.order_index ?? -1) + 1;
    if (at !== null && at < rows.length) {
      order_index = rows[at]!.order_index;
      await Promise.all(rows.slice(at).map((r) => supabase.from("itinerary_items").update({ order_index: r.order_index + 1 }).eq("id", r.id)));
    }
    const item = { day_id: did, title: place.name, type: stopTypeForPlace(place.category), start_time: time, end_time: addMinutes(time, minutes), place_id: pid, order_index };
    let res = await supabase.from("itinerary_items").insert({ ...item, duration_minutes: minutes }).select("id").single();
    if (res.error && isMissingSchema(res.error)) res = await supabase.from("itinerary_items").insert(item).select("id").single();
    const row = must(res);
    await syncPlaceStatuses(supabase, [pid]);
    refreshAll();
    return ok({ id: row.id, time });
  } catch (e) {
    return fail(e);
  }
}

const stopPatchSchema = z.object({
  id: z.uuid(),
  day_id: z.uuid().optional(),
  order_index: z.number().int().min(0).optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
});
export type StopPatch = z.input<typeof stopPatchSchema>;

/** Many stops at once: a new order, new times or a new day. Optimize, the calendar and Undo use it. */
export async function saveStops(patches: StopPatch[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(stopPatchSchema).max(500).parse(patches);
    const results = await Promise.all(
      list.map(({ id, ...rest }) => (Object.keys(rest).length ? supabase.from("itinerary_items").update(rest).eq("id", id) : Promise.resolve({ error: null }))),
    );
    for (const r of results) if (r.error) throw new Error(r.error.message);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function toggleStop(id: string, done: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("itinerary_items").update({ done: z.boolean().parse(done) }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteStop(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const sid = z.uuid().parse(id);
    const stop = mustMaybe(await supabase.from("itinerary_items").select("place_id").eq("id", sid).maybeSingle());
    must(await supabase.from("itinerary_items").delete().eq("id", sid));
    await syncPlaceStatuses(supabase, [stop?.place_id]);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Persist drag-and-drop: new day + order for each moved stop. */
export async function reorderStops(updates: { id: string; day_id: string; order_index: number }[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.object({ id: z.uuid(), day_id: z.uuid(), order_index: z.number().int().min(0) })).max(500).parse(updates);
    await Promise.all(list.map((u) => supabase.from("itinerary_items").update({ day_id: u.day_id, order_index: u.order_index }).eq("id", u.id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function duplicateDay(dayId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(dayId);
    const day = must(await supabase.from("itinerary_days").select("*").eq("id", did).single());
    const siblings = must(await supabase.from("itinerary_days").select("day_number, date").eq("trip_country_id", day.trip_country_id));
    const maxNumber = siblings.reduce((m, d) => Math.max(m, d.day_number), 0);
    const lastDate = siblings.map((s) => s.date).filter(Boolean).sort().pop() ?? null;
    const copy = must(
      await supabase
        .from("itinerary_days")
        .insert({
          trip_country_id: day.trip_country_id,
          day_number: maxNumber + 1,
          date: lastDate ? shiftIso(lastDate, 1) : null,
          city_id: day.city_id,
          title: day.title ? `${day.title} (copy)` : null,
          notes: day.notes,
        })
        .select("id")
        .single(),
    );
    const items = must(await supabase.from("itinerary_items").select("*").eq("day_id", did).order("order_index"));
    if (items.length) {
      must(
        await supabase.from("itinerary_items").insert(
          items.map((it) => ({
            day_id: copy.id,
            place_id: it.place_id,
            title: it.title,
            type: it.type,
            start_time: it.start_time,
            end_time: it.end_time,
            notes: it.notes,
            done: false,
            order_index: it.order_index,
          })),
        ),
      );
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Move a day to another position: the two days swap their number and date. */
export async function moveDay(dayId: string, targetNumber: number): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(dayId);
    const target = z.number().int().min(1).parse(targetNumber);
    const day = must(await supabase.from("itinerary_days").select("*").eq("id", did).single());
    if (day.day_number === target) return ok();
    const other = mustMaybe(
      await supabase.from("itinerary_days").select("*").eq("trip_country_id", day.trip_country_id).eq("day_number", target).maybeSingle(),
    );
    if (!other) {
      must(await supabase.from("itinerary_days").update({ day_number: target }).eq("id", did));
    } else {
      await renumber(supabase, [
        { id: day.id, day_number: other.day_number, date: other.date },
        { id: other.id, day_number: day.day_number, date: day.date },
      ]);
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteDay(dayId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(dayId);
    const day = must(await supabase.from("itinerary_days").select("trip_country_id").eq("id", did).single());
    const held = must(await supabase.from("itinerary_items").select("place_id").eq("day_id", did));
    must(await supabase.from("itinerary_days").delete().eq("id", did));
    await syncPlaceStatuses(supabase, held.map((i) => i.place_id));
    const rest = must(await supabase.from("itinerary_days").select("id, day_number").eq("trip_country_id", day.trip_country_id).order("day_number"));
    if (rest.some((d, i) => d.day_number !== i + 1)) await renumber(supabase, rest.map((d, i) => ({ id: d.id, day_number: i + 1 })));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const STOP_TO_CATEGORY: Record<StopType, PlaceCategory> = {
  activity: "sight",
  food: "food",
  transport: "transport",
  stay: "stay",
  free: "other",
};

/** One click: turn a stop into a Place in the day's city and link it. */
export async function createPlaceFromStop(stopId: string): Promise<ActionResult<{ placeId: string; cityName: string }>> {
  try {
    const { supabase } = await requireUser();
    const sid = z.uuid().parse(stopId);
    const stop = must(await supabase.from("itinerary_items").select("*").eq("id", sid).single());
    if (stop.place_id) throw new Error("This stop is already linked to a place.");
    const day = must(await supabase.from("itinerary_days").select("*").eq("id", stop.day_id).single());
    let cityId = day.city_id;
    if (!cityId) {
      const first = must(await supabase.from("cities").select("id").eq("trip_country_id", day.trip_country_id).order("order_index").limit(1));
      cityId = first[0]?.id ?? null;
    }
    if (!cityId) throw new Error("Add a city to this country first, then try again.");
    const city = must(await supabase.from("cities").select("name, lat, lng").eq("id", cityId).single());
    const place = must(
      await supabase
        .from("places")
        .insert({
          city_id: cityId,
          name: stop.title,
          category: STOP_TO_CATEGORY[(stop.type as StopType) ?? "activity"] ?? "sight",
          status: "planned",
          notes: stop.notes,
        })
        .select("id")
        .single(),
    );
    must(await supabase.from("itinerary_items").update({ place_id: place.id }).eq("id", sid));
    refreshAll();
    return ok({ placeId: place.id, cityName: city.name });
  } catch (e) {
    return fail(e);
  }
}

const wellbeingSchema = z
  .array(z.object({ date: z.iso.date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), title: z.string().trim().min(1).max(200), notes: z.string().max(1000) }))
  .min(1)
  .max(60);

/**
 * "Add to itinerary" from the jet lag plan: the stops I ticked, each on the trip's itinerary day of its date,
 * shown as "Wellbeing" (from the "Jet lag ·" title). Dates without an itinerary day are skipped and counted.
 */
export async function addWellbeingStops(tripId: string, input: z.input<typeof wellbeingSchema>): Promise<ActionResult<{ added: number; skipped: number }>> {
  try {
    const { supabase } = await requireUser();
    const tid = z.uuid().parse(tripId);
    const items = wellbeingSchema.parse(input);
    const tcs = must(await supabase.from("trip_countries").select("id").eq("trip_id", tid));
    const days = tcs.length
      ? must(await supabase.from("itinerary_days").select("id, date").in("trip_country_id", tcs.map((t) => t.id)).in("date", [...new Set(items.map((i) => i.date))]))
      : [];
    const dayOf = new Map(days.filter((d) => d.date).map((d) => [d.date!, d.id]));
    let added = 0;
    for (const item of items) {
      const dayId = dayOf.get(item.date);
      if (!dayId) continue;
      const order_index = await slotFor(supabase, dayId, item.time);
      must(await supabase.from("itinerary_items").insert({ day_id: dayId, order_index, type: "activity", title: item.title, start_time: item.time, notes: item.notes }));
      added++;
    }
    if (added) refreshAll();
    return ok({ added, skipped: items.length - added });
  } catch (e) {
    return fail(e);
  }
}
