"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { citySchema, newCitySchema, transportMode, type CityInput, type CityOutput } from "@/lib/validation";
import { legBooking } from "@/lib/country-leg";
import { cityInfoPatchSchema, mergeCityInfo, transferNotesSchema } from "@/lib/city-info";
import { collectCityPlaces } from "@/lib/entities";
import { cleanupEntityPhotos } from "@/lib/storage";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { fail, isMissingSchema, MIGRATION_019, must, mustMaybe, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export async function addCities(
  tripCountryId: string,
  cities: z.input<typeof newCitySchema>[],
): Promise<ActionResult<{ ids: string[] }>> {
  try {
    const { supabase } = await requireUser();
    const tcid = z.uuid().parse(tripCountryId);
    const list = z.array(newCitySchema).min(1, "Pick at least one city").max(50).parse(cities);
    const existing = must(await supabase.from("cities").select("name, order_index").eq("trip_country_id", tcid));
    const have = new Set(existing.map((c) => c.name.toLowerCase()));
    let next = existing.reduce((m, c) => Math.max(m, c.order_index), -1) + 1;
    const rows = list
      .filter((c) => !have.has(c.name.toLowerCase()))
      .map((c) => ({ trip_country_id: tcid, name: c.name, lat: c.lat, lng: c.lng, timezone: tzForCoords(c.lat, c.lng), order_index: next++ }));
    if (!rows.length) return ok({ ids: [] });
    const inserted = must(await supabase.from("cities").insert(rows).select("id"));
    refreshAll();
    return ok({ ids: inserted.map((r) => r.id) });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Before 019_city_details.sql the structured leg columns are missing. An empty leg is then left out, so the
 * dialog saves as it always did; only filling in the leg needs the SQL step.
 */
function splitLeg(data: CityOutput) {
  const { transport_from, transport_to, transport_carrier, transport_number, transport_depart_date, transport_depart_time, transport_arrive_time, transport_price, transport_booked, ...rest } = data;
  const empty = [transport_from, transport_to, transport_carrier, transport_number, transport_depart_date, transport_depart_time, transport_arrive_time, transport_price].every((v) => v === null) && !transport_booked;
  return { rest, empty };
}

export async function updateCity(id: string, input: CityInput): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = citySchema.parse(input);
    const cid = z.uuid().parse(id);
    // Coordinates changed and no zone typed in → look it up again.
    if (!data.timezone && data.lat != null && data.lng != null) data.timezone = tzForCoords(data.lat, data.lng);
    const res = await supabase.from("cities").update(data).eq("id", cid);
    if (isMissingSchema(res.error)) {
      const { rest, empty } = splitLeg(data);
      if (!empty) return { ok: false, error: MIGRATION_019 };
      must(await supabase.from("cities").update(rest).eq("id", cid));
    } else must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Saves the dialog, then turns its leg into a booking and links the two. */
export async function createCityLegBooking(id: string, input: CityInput): Promise<ActionResult<{ bookingId: string }>> {
  try {
    const { supabase } = await requireUser();
    const cid = z.uuid().parse(id);
    const data = citySchema.parse(input);
    if (!data.timezone && data.lat != null && data.lng != null) data.timezone = tzForCoords(data.lat, data.lng);
    const city = must(await supabase.from("cities").select("name, trip_country_id").eq("id", cid).single());
    const tc = must(await supabase.from("trip_countries").select("trip_id, country_code").eq("id", city.trip_country_id).single());
    const settings = mustMaybe(await supabase.from("settings").select("base_currency").maybeSingle());
    const row = legBooking(data, { tripId: tc.trip_id, tripCountryId: city.trip_country_id, cityId: cid, countryName: city.name, currency: settings?.base_currency ?? "USD" });
    const saved = await supabase.from("cities").update(data).eq("id", cid);
    if (isMissingSchema(saved.error)) return { ok: false, error: MIGRATION_019 };
    must(saved);
    const booking = must(await supabase.from("bookings").insert(row).select("id").single());
    must(await supabase.from("cities").update({ transport_booking_id: booking.id }).eq("id", cid));
    refreshAll();
    return ok({ bookingId: booking.id });
  } catch (e) {
    return fail(e);
  }
}

/** "Mark as visited without dates", and the choice between Wishlist and Planned for a city without dates. */
export async function setCityStatus(id: string, status: "wishlist" | "planned" | "visited"): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("cities").update({ status: z.enum(["wishlist", "planned", "visited"]).parse(status) }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Inline edit on the city page: only the sent fields of "Getting around", "Neighbourhoods", "Safety" and "Useful links" change. */
export async function saveCityInfo(id: string, patch: z.input<typeof cityInfoPatchSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const cid = z.uuid().parse(id);
    const fields = cityInfoPatchSchema.parse(patch);
    const current = await supabase.from("cities").select("local_info").eq("id", cid).single();
    if (isMissingSchema(current.error)) return { ok: false, error: MIGRATION_019 };
    const next = mergeCityInfo(must(current).local_info, fields);
    const res = await supabase.from("cities").update({ local_info: next }).eq("id", cid);
    if (isMissingSchema(res.error)) return { ok: false, error: MIGRATION_019 };
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The free "Transfer to centre" notes, one per arrival point. */
export async function saveTransferNotes(id: string, notes: z.input<typeof transferNotesSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("cities").update({ transfer_notes: transferNotesSchema.parse(notes) }).eq("id", z.uuid().parse(id));
    if (isMissingSchema(res.error)) return { ok: false, error: MIGRATION_019 };
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The optional spending cap of one city, in the base currency. Empty removes it. */
export async function saveCityBudgetCap(id: string, cap: number | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const value = z.number().positive().max(1e12).nullable().parse(cap);
    const res = await supabase.from("cities").update({ budget_cap: value }).eq("id", z.uuid().parse(id));
    if (isMissingSchema(res.error)) return { ok: false, error: MIGRATION_019 };
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function saveCityNotes(id: string, notes: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("cities").update({ notes: z.string().max(50000).parse(notes) || null }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function reorderCities(ids: string[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).parse(ids);
    await Promise.all(list.map((id, i) => supabase.from("cities").update({ order_index: i }).eq("id", id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCity(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const cid = z.uuid().parse(id);
    const placeIds = await collectCityPlaces(supabase, [cid]);
    await cleanupEntityPhotos(supabase, [cid, ...placeIds]);
    must(await supabase.from("cities").delete().eq("id", cid));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Quick inline edit from the route list: how do I get to this city? */
export async function setCityTransport(id: string, mode: string | null, note?: string | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const patch: { transport_mode: string | null; transport_note?: string | null } = { transport_mode: transportMode.parse(mode) };
    if (note !== undefined) patch.transport_note = z.string().trim().max(160).nullable().parse(note) || null;
    must(await supabase.from("cities").update(patch).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
