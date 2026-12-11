"use server";
import { byNumber, byText, selectInBatches } from "@/lib/in-batches";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { memorySchema, type MemoryInput } from "@/lib/validation";
import { cleanupEntityPhotos, signPhotoPaths } from "@/lib/storage";
import { tripPhotoRows } from "@/lib/server/trip-photos";
import { fail, isMissingSchema, MIGRATION_007, MIGRATION_011, MIGRATION_025, MIGRATION_026, MIGRATION_029, must, ok, refreshAll } from "@/actions/_util";
import { getDayWeather } from "@/lib/server/weather";
import { reverseGeocode } from "@/lib/server/reverse-geocode";
import { weatherFromCode } from "@/lib/climate";
import { todayIso } from "@/lib/dates";
import type { MemoryPatch } from "@/lib/memory-checks";
import type { ActionResult } from "@/lib/types";
import type { MemoryLinkOptions, TripPhotoOption } from "@/lib/memory-links";

type MemoryRow = z.output<typeof memorySchema>;
type Client = Awaited<ReturnType<typeof requireUser>>["supabase"];

const NEW_COLUMNS = ["memory_type", "is_private", "cover_photo_id", "weather", "is_draft", "exclude_from_recap"] as const;
type Write = MemoryRow & { weather?: unknown };

/**
 * Insert or update one memory. Columns from later SQL steps are left out when the database doesn't have
 * them yet: an itinerary day (007) or "Private" (025) fail loudly instead, because quietly dropping
 * them would lose a link or share a memory I meant to keep to myself.
 */
async function writeMemory(supabase: Client, data: Write, id?: string): Promise<{ id: string; warning: string | null }> {
  const run = (row: Partial<Write>) =>
    id ? supabase.from("memories").update(row as never).eq("id", id).select("id").single() : supabase.from("memories").insert(row as never).select("id").single();
  const first = await run(data);
  if (!first.error) return { id: first.data.id, warning: null };
  if (!isMissingSchema(first.error)) throw new Error(first.error.message);
  if (/exclude_from_recap/.test(first.error.message)) {
    // Only the recap column (029) is missing: everything else saves, and leaving it out fails loudly.
    if (data.exclude_from_recap) throw new Error(MIGRATION_029());
    const { exclude_from_recap: _recap, ...rest } = data;
    return writeMemory(supabase, rest, id);
  }
  // A draft saved as published would show up everywhere, so it fails instead.
  if (data.is_draft) throw new Error(/is_draft/.test(first.error.message) ? MIGRATION_026() : MIGRATION_025());
  if (data.is_private) throw new Error(MIGRATION_025());
  if (/is_draft/.test(first.error.message)) {
    // Only the drafts column is missing: publishing still works without it.
    const { is_draft: _draft, ...published } = data;
    const retry = await run(published);
    if (!retry.error) return { id: retry.data.id, warning: null };
    if (!isMissingSchema(retry.error)) throw new Error(retry.error.message);
  }
  const rest: Partial<Write> = { ...data };
  for (const k of NEW_COLUMNS) delete rest[k];
  const second = await run(rest);
  if (!second.error) return { id: second.data.id, warning: data.memory_type || data.cover_photo_id ? MIGRATION_025() : null };
  if (!isMissingSchema(second.error)) throw new Error(second.error.message);
  if (data.itinerary_day_id) throw new Error(MIGRATION_007());
  const { itinerary_day_id: _day, ...noDay } = rest;
  return { id: must(await run(noDay)).id, warning: null };
}

/** A small weather snapshot for the memory's city and date; null when there is nothing to fetch or it failed. */
async function weatherFor(supabase: Client, data: MemoryRow) {
  if (!data.city_id) return null;
  const city = (await supabase.from("cities").select("lat, lng").eq("id", data.city_id).maybeSingle()).data;
  if (city?.lat == null || city.lng == null) return null;
  const w = await getDayWeather(city.lat, city.lng, data.date, todayIso());
  return w ? { ...w, label: weatherFromCode(w.code).label } : null;
}

export async function createMemory(input: MemoryInput): Promise<ActionResult<{ id: string; warning: string | null }>> {
  try {
    const { supabase } = await requireUser();
    const data = memorySchema.parse(input);
    const weather = await weatherFor(supabase, data);
    const res = await writeMemory(supabase, weather ? { ...data, weather } : data);
    refreshAll();
    return ok(res);
  } catch (e) {
    return fail(e);
  }
}

export async function updateMemory(id: string, input: MemoryInput): Promise<ActionResult<{ id: string; warning: string | null }>> {
  try {
    const { supabase } = await requireUser();
    const mid = z.uuid().parse(id);
    const data = memorySchema.parse(input);
    // Fetched again only when the date or city changed, or there is none yet.
    const before = (await supabase.from("memories").select("*").eq("id", mid).single()).data as (MemoryRow & { weather?: unknown }) | null;
    const stale = !before || before.date !== data.date || before.city_id !== data.city_id || !before.weather;
    const row: Write = stale ? { ...data, weather: await weatherFor(supabase, data) } : data;
    const res = await writeMemory(supabase, row, mid);
    refreshAll();
    return ok(res);
  } catch (e) {
    return fail(e);
  }
}

/** A one-click fix from a conflict warning: only the fields named change. */
export async function patchMemory(id: string, patch: MemoryPatch): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = z
      .object({ city_id: z.uuid().nullish(), trip_country_id: z.uuid().nullish(), place_id: z.uuid().nullish(), itinerary_day_id: z.uuid().nullish(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })
      .strict()
      .parse(patch);
    const mid = z.uuid().parse(id);
    const res = await supabase.from("memories").update(data).eq("id", mid);
    if (res.error && isMissingSchema(res.error) && data.itinerary_day_id) throw new Error(MIGRATION_007());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Favourite, Private, the type and the cover: each saved on its own click. */
export async function setMemoryFlags(id: string, flags: { favorite?: boolean; is_private?: boolean; memory_type?: string | null; cover_photo_id?: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = z
      .object({ favorite: z.boolean().optional(), is_private: z.boolean().optional(), memory_type: z.enum(["before", "during", "after"]).nullish(), cover_photo_id: z.uuid().nullish() })
      .strict()
      .parse(flags);
    const res = await supabase.from("memories").update(data as never).eq("id", z.uuid().parse(id));
    if (res.error && isMissingSchema(res.error)) throw new Error(MIGRATION_025());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Publish a draft: it joins the timeline, gallery and map. */
export async function publishMemory(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("memories").update({ is_draft: false } as never).eq("id", z.uuid().parse(id));
    if (res.error && isMissingSchema(res.error)) throw new Error(MIGRATION_026());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** "Use date" / "Use place" on a photo: its gallery label shows its own EXIF values. Nothing else changes. */
export async function setPhotoDisplay(id: string, flags: { use_own_date?: boolean; use_own_place?: boolean }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = z.object({ use_own_date: z.boolean().optional(), use_own_place: z.boolean().optional() }).strict().parse(flags);
    const res = await supabase.from("photos").update(data as never).eq("id", z.uuid().parse(id));
    if (res.error && isMissingSchema(res.error)) throw new Error(MIGRATION_025());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** "Skip today" on the daily prompt. Remembered per trip and date. */
export async function skipMemoryPrompt(tripId: string, date: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("memory_prompt_skips").upsert({ trip_id: z.uuid().parse(tripId), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(date) }, { onConflict: "user_id,trip_id,date" });
    if (res.error && isMissingSchema(res.error)) throw new Error(MIGRATION_025());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** "Mahé, Seychelles" for a photo's GPS, in English. Null when the lookup fails: the UI then shows the coordinates. */
export async function placeNameAt(lat: number, lng: number): Promise<ActionResult<string | null>> {
  try {
    await requireUser();
    const p = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).parse({ lat, lng });
    return ok(await reverseGeocode(p.lat, p.lng));
  } catch (e) {
    return fail(e);
  }
}

/** The places and itinerary days of one trip, for the memory form's optional links. */
export async function memoryLinkOptions(tripId: string): Promise<ActionResult<MemoryLinkOptions>> {
  try {
    const { supabase } = await requireUser();
    const tcs = must(await supabase.from("trip_countries").select("id").eq("trip_id", z.uuid().parse(tripId)));
    const countryIds = tcs.map((t) => t.id);
    if (!countryIds.length) return ok({ places: [], days: [] });
    const [cities, days] = await Promise.all([
      selectInBatches<{ id: string }>(countryIds, (chunk) => supabase.from("cities").select("id").in("trip_country_id", chunk)),
      selectInBatches<{ id: string; trip_country_id: string; day_number: number; date: string | null; city_id: string | null; title: string | null }>(countryIds, (chunk) => supabase.from("itinerary_days").select("id, trip_country_id, day_number, date, city_id, title").in("trip_country_id", chunk).order("day_number"), byNumber((d) => d.day_number)),
    ]);
    const cityIds = must(cities).map((c) => c.id);
    const places = cityIds.length ? must(await selectInBatches<{ id: string; name: string; city_id: string; lat: number | null; lng: number | null }>(cityIds, (chunk) => supabase.from("places").select("id, name, city_id, lat, lng").in("city_id", chunk).order("name"), byText((p) => p.name))) : [];
    return ok({ places, days: must(days) });
  } catch (e) {
    return fail(e);
  }
}

export async function linkMemory(id: string, link: { city_id?: string | null; place_id?: string | null; trip_country_id?: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const data = z.object({ city_id: z.uuid().nullish(), place_id: z.uuid().nullish(), trip_country_id: z.uuid().nullish() }).parse(link);
    must(await supabase.from("memories").update(data).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteMemory(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const mid = z.uuid().parse(id);
    await cleanupEntityPhotos(supabase, [mid]);
    must(await supabase.from("memories").delete().eq("id", mid));
    must(await supabase.from("shares").delete().eq("target_id", mid));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Photos the trip already has that this memory could take: not receipts, not in another memory. */
export async function tripPhotoOptions(tripId: string, memoryId?: string): Promise<ActionResult<TripPhotoOption[]>> {
  try {
    const { supabase } = await requireUser();
    const mid = memoryId ? z.uuid().parse(memoryId) : null;
    const { rows, canAttach } = await tripPhotoRows(supabase, z.uuid().parse(tripId));
    if (!rows.length) return ok([]);
    if (!canAttach) throw new Error(MIGRATION_011());
    const free = rows.filter((p) => !p.memory_id || p.memory_id === mid);
    const urls = await signPhotoPaths(supabase, free.map((p) => p.thumb_path ?? p.path));
    return ok(free.map((p) => ({ id: p.id, thumbUrl: urls[p.thumb_path ?? p.path] ?? null, caption: p.caption, attached: mid !== null && p.memory_id === mid })));
  } catch (e) {
    return fail(e);
  }
}

/** Makes these the photos attached to a memory. Its own uploads are untouched. */
export async function setMemoryPhotos(memoryId: string, photoIds: string[]): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const mid = z.uuid().parse(memoryId);
    const wanted = new Set(z.array(z.uuid()).max(200).parse(photoIds));
    const memory = must(await supabase.from("memories").select("trip_id").eq("id", mid).single());
    const { rows, canAttach } = await tripPhotoRows(supabase, memory.trip_id);
    if (!canAttach) throw new Error(MIGRATION_011());
    const add = rows.filter((p) => wanted.has(p.id) && p.memory_id !== mid).map((p) => p.id);
    // Cleared by memory, not by trip, so photos left over from before the memory changed trips go too.
    const linked = must(await supabase.from("photos").select("id").eq("memory_id", mid));
    const drop = linked.filter((p) => !wanted.has(p.id)).map((p) => p.id);
    if (drop.length) must(await supabase.from("photos").update({ memory_id: null }).in("id", drop));
    if (add.length) must(await supabase.from("photos").update({ memory_id: mid }).in("id", add));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
