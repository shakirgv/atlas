"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { placeSchema, type PlaceInput } from "@/lib/validation";
import { mergedPlacePatch } from "@/lib/place-duplicates";
import { addMinutes, stopTypeForPlace } from "@/lib/place-list";
import { cleanupEntityPhotos } from "@/lib/storage";
import { IMPORT_SOURCE, isDuplicateOf, MAX_IMPORT_ROWS } from "@/lib/google-import";
import { derivedStatus } from "@/lib/place-status";
import { syncPlaceStatuses } from "@/lib/server/place-status";
import { todayIso } from "@/lib/dates";
import { fail, isMissingSchema, MIGRATION_020, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult, PlaceCategory, PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORIES, PLACE_STATUSES } from "@/lib/types";

/** The columns 020_place_planning.sql adds. Saved only when they hold something, so an ordinary save never depends on that file. */
const PLANNING_COLUMNS = ["must_see", "visit_minutes", "ticket_needed", "ticket_price", "ticket_booked", "ticket_url", "phone", "source"] as const;
type Row = Record<string, unknown>;

function planningFields(data: Row) {
  const out: Row = {};
  for (const k of PLANNING_COLUMNS) {
    const v = data[k];
    if (v !== undefined && v !== null && v !== false && v !== "") out[k] = v;
  }
  return out;
}

export async function createPlace(input: PlaceInput): Promise<ActionResult<{ id: string; needsMigration?: boolean; dayError?: string }>> {
  try {
    const { supabase } = await requireUser();
    const { add_to_day, add_time, ...data } = placeSchema.parse(input);
    const base: Row = Object.fromEntries(Object.entries(data).filter(([k]) => !(PLANNING_COLUMNS as readonly string[]).includes(k)));
    // A new place is Want to go or Visited; being on a day (below) is what makes it Planned.
    base.status = data.status === "visited" ? "visited" : "want";
    const extra = planningFields(data);
    let needsMigration = false;
    let res = await supabase.from("places").insert({ ...base, ...extra } as never).select("id").single();
    if (res.error && isMissingSchema(res.error) && Object.keys(extra).length) {
      needsMigration = true;
      res = await supabase.from("places").insert(base as never).select("id").single();
    }
    const row = must(res);
    let dayError: string | null = null;
    if (add_to_day) {
      const day = await schedulePlace(row.id, add_to_day, add_time ?? null, data.visit_minutes ?? null);
      if (!day.ok) dayError = day.error;
    }
    refreshAll();
    return ok({ id: row.id, needsMigration, ...(dayError ? { dayError } : {}) });
  } catch (e) {
    return fail(e);
  }
}

export async function updatePlace(id: string, input: PlaceInput): Promise<ActionResult<{ needsMigration?: boolean; dayError?: string }>> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(id);
    const { add_to_day, add_time, ...data } = placeSchema.parse(input);
    const base: Row = Object.fromEntries(Object.entries(data).filter(([k]) => !(PLANNING_COLUMNS as readonly string[]).includes(k)));
    const scheduled = must(await supabase.from("itinerary_items").select("id").eq("place_id", pid).limit(1)).length > 0;
    base.status = derivedStatus(data.status, scheduled);
    // Every planning column is written, so clearing a ticket or the must-see mark sticks.
    const full: Row = { ...base };
    for (const k of PLANNING_COLUMNS) full[k] = data[k] ?? (k === "must_see" || k === "ticket_needed" || k === "ticket_booked" ? false : null);
    let needsMigration = false;
    let res = await supabase.from("places").update(full as never).eq("id", pid);
    if (res.error && isMissingSchema(res.error)) {
      needsMigration = Object.keys(planningFields(data)).length > 0;
      res = await supabase.from("places").update(base as never).eq("id", pid);
    }
    must(res);
    let dayError: string | undefined;
    if (add_to_day) {
      const day = await schedulePlace(pid, add_to_day, add_time ?? null, data.visit_minutes ?? null);
      if (!day.ok) dayError = day.error;
    }
    refreshAll();
    return ok({ needsMigration, ...(dayError ? { dayError } : {}) });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Sets what a person can set: Want to go or Visited. Planned follows the itinerary, so asking for Want to go
 * on a place that is on a day leaves it Planned. Returns what it ended up as, and what it was, for Undo.
 */
export async function setPlaceStatus(id: string, status: PlaceStatus): Promise<ActionResult<{ status: PlaceStatus; previous: PlaceStatus }>> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(id);
    const wanted = z.enum(PLACE_STATUSES).parse(status);
    const place = must(await supabase.from("places").select("status").eq("id", pid).single());
    const scheduled = must(await supabase.from("itinerary_items").select("id").eq("place_id", pid).limit(1)).length > 0;
    const next = derivedStatus(wanted, scheduled);
    if (next !== place.status) must(await supabase.from("places").update({ status: next }).eq("id", pid));
    refreshAll();
    return ok({ status: next, previous: place.status as PlaceStatus });
  } catch (e) {
    return fail(e);
  }
}

/** Several places at once (bulk Set status), with each one's earlier status so the whole change can be undone. */
export async function setPlacesStatus(ids: string[], status: PlaceStatus): Promise<ActionResult<{ previous: Record<string, PlaceStatus> }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).min(1).max(500).parse(ids);
    const wanted = z.enum(PLACE_STATUSES).parse(status);
    const places = must(await supabase.from("places").select("id, status").in("id", list));
    const items = must(await supabase.from("itinerary_items").select("place_id").in("place_id", list));
    const scheduled = new Set(items.map((i) => i.place_id));
    const previous: Record<string, PlaceStatus> = {};
    for (const p of places) {
      const next = derivedStatus(wanted, scheduled.has(p.id));
      previous[p.id] = p.status as PlaceStatus;
      if (next !== p.status) must(await supabase.from("places").update({ status: next }).eq("id", p.id));
    }
    refreshAll();
    return ok({ previous });
  } catch (e) {
    return fail(e);
  }
}

/** Restores earlier statuses (Undo of a bulk change). Each still follows the itinerary. */
export async function restorePlaceStatuses(previous: Record<string, PlaceStatus>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const entries = Object.entries(z.record(z.uuid(), z.enum(PLACE_STATUSES)).parse(previous)).slice(0, 500);
    for (const [id, status] of entries) must(await supabase.from("places").update({ status }).eq("id", id));
    await syncPlaceStatuses(supabase, entries.map(([id]) => id));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Did you visit it?" after a planned day has passed. Yes makes it Visited. No takes it off the days that have
 * passed, which puts it back to Want to go unless another day is still ahead.
 */
export async function confirmVisit(placeId: string, visited: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(placeId);
    if (visited) {
      must(await supabase.from("places").update({ status: "visited" }).eq("id", pid));
    } else {
      const items = must(await supabase.from("itinerary_items").select("id, day_id").eq("place_id", pid));
      const days = items.length ? must(await supabase.from("itinerary_days").select("id, date").in("id", items.map((i) => i.day_id))) : [];
      const today = todayIso();
      const past = new Set(days.filter((d) => d.date && d.date < today).map((d) => d.id));
      const drop = items.filter((i) => past.has(i.day_id)).map((i) => i.id);
      if (drop.length) must(await supabase.from("itinerary_items").delete().in("id", drop));
      await syncPlaceStatuses(supabase, [pid]);
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function setPlaceRating(id: string, rating: number | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const r = z.number().int().min(1).max(5).nullable().parse(rating);
    must(await supabase.from("places").update({ rating: r }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * Folds duplicates into the place being kept. Links move before anything is deleted, so a failure part way
 * leaves every stop, memory and photo attached to a place, and running the merge again finishes it.
 * The photos move along with their files, so `deletePlace`'s cleanup must not run here.
 */
export async function mergePlaces(keepId: string, duplicateIds: string[]): Promise<ActionResult<{ stops: number; memories: number; photos: number }>> {
  try {
    const { supabase } = await requireUser();
    const keep = z.uuid().parse(keepId);
    const ids = Array.from(new Set(z.array(z.uuid()).min(1, { error: () => tr("errors.server.places.pickAPlaceToMerge") }).max(50).parse(duplicateIds)));
    if (ids.includes(keep)) throw new Error(tr("errors.mergeSelf"));
    const rows = must(await supabase.from("places").select("*").in("id", [keep, ...ids]));
    const kept = rows.find((p) => p.id === keep);
    const duplicates = rows.filter((p) => p.id !== keep);
    if (!kept || duplicates.length !== ids.length) throw new Error(tr("errors.mergeMissing"));
    if (duplicates.some((p) => p.city_id !== kept.city_id)) throw new Error(tr("errors.mergeOtherCity"));

    const stops = must(await supabase.from("itinerary_items").update({ place_id: keep }).in("place_id", ids).select("id"));
    const memories = must(await supabase.from("memories").update({ place_id: keep }).in("place_id", ids).select("id"));
    const existing = must(await supabase.from("photos").select("order_index").eq("entity_type", "place").eq("entity_id", keep).order("order_index", { ascending: false }).limit(1));
    const photos = must(await supabase.from("photos").select("id").eq("entity_type", "place").in("entity_id", ids).order("order_index"));
    const next = (existing[0]?.order_index ?? -1) + 1;
    for (const [i, p] of photos.entries()) must(await supabase.from("photos").update({ entity_id: keep, order_index: next + i }).eq("id", p.id));

    must(await supabase.from("places").update(mergedPlacePatch(kept, duplicates)).eq("id", keep));
    must(await supabase.from("places").delete().in("id", ids));
    await syncPlaceStatuses(supabase, [keep]);
    refreshAll();
    return ok({ stops: stops.length, memories: memories.length, photos: photos.length });
  } catch (e) {
    return fail(e);
  }
}

/** The places already saved in a city, so adding one can point at an existing place with a similar name. */
export async function loadCityPlaces(cityId: string): Promise<ActionResult<{ id: string; name: string; city_id: string; lat: number | null; lng: number | null; status: string; address: string | null }[]>> {
  try {
    const { supabase } = await requireUser();
    const rows = must(await supabase.from("places").select("id, name, city_id, lat, lng, status, address").eq("city_id", z.uuid().parse(cityId)).order("created_at"));
    return ok(rows);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Puts a saved place into a day of its own country's itinerary as a linked stop, after the day's other stops.
 * Being on a day makes a place Planned. `durationMinutes` (or the place's own visit time) becomes the stop's length.
 */
export async function schedulePlace(placeId: string, dayId: string, startTime?: string | null, durationMinutes?: number | null): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(placeId);
    const did = z.uuid().parse(dayId);
    const time = z
      .string()
      .regex(/^\d{2}:\d{2}$/, { error: () => tr("validation.timeFormat") })
      .nullish()
      .or(z.literal(""))
      .transform((v) => v || null)
      .parse(startTime);
    const place = must(await supabase.from("places").select("*").eq("id", pid).single());
    const [day, city] = await Promise.all([
      supabase.from("itinerary_days").select("id, trip_country_id").eq("id", did).single().then(must),
      supabase.from("cities").select("trip_country_id").eq("id", place.city_id).single().then(must),
    ]);
    if (day.trip_country_id !== city.trip_country_id) throw new Error(tr("errors.dayOtherCountry"));
    const last = must(await supabase.from("itinerary_items").select("order_index").eq("day_id", did).order("order_index", { ascending: false }).limit(1));
    const minutes = z.number().int().min(5).max(1440).nullish().parse(durationMinutes ?? place.visit_minutes ?? null) ?? null;
    const item = { day_id: did, title: place.name, type: stopTypeForPlace(place.category), start_time: time, end_time: time && minutes ? addMinutes(time, minutes) : null, place_id: pid, order_index: (last[0]?.order_index ?? -1) + 1 };
    let res = await supabase.from("itinerary_items").insert({ ...item, ...(minutes ? { duration_minutes: minutes } : {}) }).select("id").single();
    // Before 020_place_planning.sql the length can't be stored; the stop is still added, with an end time when it has a start.
    if (res.error && isMissingSchema(res.error) && minutes) res = await supabase.from("itinerary_items").insert(item).select("id").single();
    const row = must(res);
    await syncPlaceStatuses(supabase, [pid]);
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}

/** Undo for `schedulePlace`: takes the stop back out of its day. The place goes back to what the itinerary says. */
export async function unschedulePlace(stopId: string, placeId: string, _previousStatus?: PlaceStatus): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(placeId);
    must(await supabase.from("itinerary_items").delete().eq("id", z.uuid().parse(stopId)).eq("place_id", pid));
    await syncPlaceStatuses(supabase, [pid]);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Bulk Set category. Returns each place's earlier category so the change can be undone. */
export async function setPlacesCategory(ids: string[], category: PlaceCategory): Promise<ActionResult<{ previous: Record<string, PlaceCategory> }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).min(1).max(500).parse(ids);
    const next = z.enum(PLACE_CATEGORIES).parse(category);
    const rows = must(await supabase.from("places").select("id, category").in("id", list));
    must(await supabase.from("places").update({ category: next }).in("id", list));
    refreshAll();
    return ok({ previous: Object.fromEntries(rows.map((r) => [r.id, r.category as PlaceCategory])) });
  } catch (e) {
    return fail(e);
  }
}

export async function restorePlaceCategories(previous: Record<string, PlaceCategory>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const entries = Object.entries(z.record(z.uuid(), z.enum(PLACE_CATEGORIES)).parse(previous)).slice(0, 500);
    for (const [id, category] of entries) must(await supabase.from("places").update({ category }).eq("id", id));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Marks or unmarks places as must-see (one or many). Returns the earlier marks for Undo. */
export async function setPlacesMustSee(ids: string[], mustSee: boolean): Promise<ActionResult<{ previous: Record<string, boolean> }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).min(1).max(500).parse(ids);
    const value = z.boolean().parse(mustSee);
    const rows = await supabase.from("places").select("id, must_see").in("id", list);
    if (rows.error) return isMissingSchema(rows.error) ? { ok: false, error: MIGRATION_020() } : fail(rows.error);
    const res = await supabase.from("places").update({ must_see: value }).in("id", list);
    if (res.error) return isMissingSchema(res.error) ? { ok: false, error: MIGRATION_020() } : fail(res.error);
    refreshAll();
    return ok({ previous: Object.fromEntries((rows.data ?? []).map((r) => [r.id, Boolean(r.must_see)])) });
  } catch (e) {
    return fail(e);
  }
}

export async function restorePlaceMustSee(previous: Record<string, boolean>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const entries = Object.entries(z.record(z.uuid(), z.boolean()).parse(previous)).slice(0, 500);
    for (const [id, must_see] of entries) must(await supabase.from("places").update({ must_see }).eq("id", id));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Bulk delete (after the person confirmed). Photos go with the places. */
export async function deletePlaces(ids: string[]): Promise<ActionResult<{ deleted: number }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).min(1).max(500).parse(ids);
    await cleanupEntityPhotos(supabase, list);
    must(await supabase.from("places").delete().in("id", list));
    refreshAll();
    return ok({ deleted: list.length });
  } catch (e) {
    return fail(e);
  }
}

export async function deletePlace(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(id);
    await cleanupEntityPhotos(supabase, [pid]);
    must(await supabase.from("places").delete().eq("id", pid));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The itinerary days a new place in this city can go on, for the dialog's "Add to day". */
export async function loadCityDays(cityId: string): Promise<ActionResult<{ id: string; day_number: number; date: string | null }[]>> {
  try {
    const { supabase } = await requireUser();
    const cid = z.uuid().parse(cityId);
    const city = must(await supabase.from("cities").select("trip_country_id").eq("id", cid).single());
    const [days, siblings] = await Promise.all([
      supabase.from("itinerary_days").select("id, day_number, date, city_id").eq("trip_country_id", city.trip_country_id).order("day_number").then(must),
      supabase.from("cities").select("id").eq("trip_country_id", city.trip_country_id).then(must),
    ]);
    const only = siblings.length === 1;
    return ok(days.filter((d) => d.city_id === cid || (only && !d.city_id)).map((d) => ({ id: d.id, day_number: d.day_number, date: d.date })));
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Create booking" for a place whose ticket is booked: an activity booking linked to the place and to the day it is on,
 * with the ticket price as its cost. Asking twice returns the booking that already exists.
 */
export async function createTicketBooking(placeId: string): Promise<ActionResult<{ bookingId: string; created: boolean }>> {
  try {
    const { supabase } = await requireUser();
    const pid = z.uuid().parse(placeId);
    const place = must(await supabase.from("places").select("*").eq("id", pid).single());
    if (place.ticket_booking_id) return ok({ bookingId: place.ticket_booking_id, created: false });
    const city = must(await supabase.from("cities").select("id, trip_country_id").eq("id", place.city_id).single());
    const country = must(await supabase.from("trip_countries").select("trip_id").eq("id", city.trip_country_id).single());
    const items = must(await supabase.from("itinerary_items").select("day_id, start_time").eq("place_id", pid));
    const days = items.length ? must(await supabase.from("itinerary_days").select("id, date").in("id", items.map((i) => i.day_id))) : [];
    const today = todayIso();
    const dated = days.filter((d) => d.date).sort((a, b) => (a.date! >= today ? 0 : 1) - (b.date! >= today ? 0 : 1) || a.date!.localeCompare(b.date!));
    const day = dated[0] ?? days[0] ?? null;
    const time = items.find((i) => i.day_id === day?.id)?.start_time?.slice(0, 5) ?? "00:00";
    const row = {
      trip_id: country.trip_id,
      trip_country_id: city.trip_country_id,
      city_id: city.id,
      type: "tour",
      title: place.name,
      from_label: place.address,
      start_at: day?.date ? `${day.date}T${time}` : null,
      cost: place.ticket_price,
      currency: place.cost_currency,
      status: "booked",
    };
    let res = await supabase.from("bookings").insert({ ...row, place_id: pid, day_id: day?.id ?? null } as never).select("id").single();
    if (res.error && isMissingSchema(res.error)) res = await supabase.from("bookings").insert(row as never).select("id").single();
    const booking = must(res);
    const link = await supabase.from("places").update({ ticket_booked: true, ticket_booking_id: booking.id }).eq("id", pid);
    if (link.error && !isMissingSchema(link.error)) throw new Error(link.error.message);
    refreshAll();
    return ok({ bookingId: booking.id, created: true });
  } catch (e) {
    return fail(e);
  }
}

/** The saved places' names and pins, so an import preview can mark the ones already saved. */
export async function listPlaceStubs(): Promise<ActionResult<{ city_id: string; name: string; lat: number | null; lng: number | null }[]>> {
  try {
    const { supabase } = await requireUser();
    return ok(must(await supabase.from("places").select("city_id, name, lat, lng").limit(10000)));
  } catch (e) {
    return fail(e);
  }
}

const importRowSchema = z.object({
  name: z.string().trim().min(1).max(160),
  city_id: z.uuid(),
  category: z.enum(PLACE_CATEGORIES),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  address: z.string().trim().max(300).nullish().transform((v) => v || null),
  url: z.string().trim().max(500).nullish().transform((v) => (v && /^https?:\/\//i.test(v) ? v : null)),
  note: z.string().trim().max(20000).nullish().transform((v) => v || null),
});
export type ImportPlaceRow = z.input<typeof importRowSchema>;

/**
 * Saves the rows picked in the import preview as Want to go, noting where they came from. A row already saved in
 * its city is skipped, so running the same import twice adds nothing. The file itself never reaches the server:
 * only these rows do.
 */
export async function importPlaces(rows: ImportPlaceRow[]): Promise<ActionResult<{ imported: number; skippedDuplicates: number; withoutPin: number }>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(importRowSchema).min(1, { error: () => tr("errors.server.places.nothingToImport") }).max(MAX_IMPORT_ROWS, { error: () => tr("errors.server.places.atMostRowsAtA", { max: MAX_IMPORT_ROWS }) }).parse(rows);
    const cityIds = [...new Set(list.map((r) => r.city_id))];
    const existing = must(await supabase.from("places").select("city_id, name, lat, lng").in("city_id", cityIds).limit(10000));
    const known = [...existing];
    const fresh: typeof list = [];
    let skippedDuplicates = 0;
    for (const r of list) {
      if (isDuplicateOf(r, r.city_id, known)) {
        skippedDuplicates++;
        continue;
      }
      fresh.push(r);
      known.push({ city_id: r.city_id, name: r.name, lat: r.lat, lng: r.lng });
    }
    let withSource = true;
    for (let i = 0; i < fresh.length; i += 200) {
      const chunk = fresh.slice(i, i + 200).map((r) => ({ city_id: r.city_id, name: r.name, category: r.category, lat: r.lat, lng: r.lng, address: r.address, url: r.url, notes: r.note, status: "want" }));
      let res = withSource ? await supabase.from("places").insert(chunk.map((c) => ({ ...c, source: IMPORT_SOURCE })) as never) : { error: { code: "PGRST204", message: "" } };
      if (res.error && isMissingSchema(res.error)) {
        // Before 020_place_planning.sql the source has no column of its own, so it goes into the notes.
        withSource = false;
        res = await supabase.from("places").insert(chunk.map((c) => ({ ...c, notes: [c.notes, IMPORT_SOURCE].filter(Boolean).join("\n\n") })) as never);
      }
      must({ data: true, error: res.error });
    }
    refreshAll();
    return ok({ imported: fresh.length, skippedDuplicates, withoutPin: fresh.filter((r) => r.lat == null || r.lng == null).length });
  } catch (e) {
    return fail(e);
  }
}
