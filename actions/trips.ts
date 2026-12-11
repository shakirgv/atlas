"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { newTripExtrasSchema, tripSchema, type NewTripExtras, type TripInput } from "@/lib/validation";
import { getCountry } from "@/lib/countries";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { defaultPacking } from "@/lib/trip-templates";
import { insertPackingRows } from "@/lib/server/packing-rows";
import { cleanupTrips } from "@/lib/entities";
import { fail, isMissingSchema, MIGRATION_011, MIGRATION_013, MIGRATION_015, must, ok, refreshAll } from "@/actions/_util";
import { copiedCover, discardTrip, insertPlan, loadCopySource } from "@/lib/server/trip-create";
import { duplicateDates, planTrip, stopsOf, type DraftStop } from "@/lib/trip-plan";
import { todayIso } from "@/lib/dates";
import { COUNTDOWN_TASKS } from "@/lib/countdown-tasks";
import { cookies } from "next/headers";
import { ACTIVE_TRIP_COOKIE } from "@/lib/config";
import type { ActionResult } from "@/lib/types";

const needs013 = (e: { code?: string; message?: string } | null) => isMissingSchema(e) && /travellers/.test(e?.message ?? "");

/**
 * Saves with `travellers`; before 013_trip_travellers.sql has been run that column is missing, so an unset
 * value is dropped and the trip saves as it always did. Only marking a trip solo needs the SQL step.
 */
async function saveTrip<R extends { error: { code?: string; message: string } | null }>(input: TripInput, write: (row: Record<string, unknown>) => PromiseLike<R>): Promise<R | "needs013"> {
  const { travellers, ...rest } = tripSchema.parse(input);
  const res = await write({ ...rest, travellers: travellers ?? null });
  if (!needs013(res.error)) return res;
  if (travellers != null) return "needs013";
  return write(rest);
}

/** Creates the trip with its route, and what a template or a copied trip brings along. */
export async function createTrip(input: TripInput, extras?: NewTripExtras): Promise<ActionResult<{ id: string; countryIds: string[]; cityIds: string[] }>> {
  try {
    const { supabase } = await requireUser();
    const more = newTripExtrasSchema.parse(extras ?? {});
    const trip = tripSchema.parse(input);
    const source = more.copyFrom ? await loadCopySource(supabase, more.copyFrom) : null;
    const id = crypto.randomUUID();
    const today = todayIso();
    const stops = more.stops.map((s) => ({ ...s, code: s.code.toUpperCase() })).filter((s) => getCountry(s.code));
    const plan = planTrip({ tripId: id, start: trip.start_date ?? null, end: trip.end_date ?? null, stops, source, makeId: () => crypto.randomUUID(), today, timezone: tzForCoords });
    const cover = source ? copiedCover(source, id, plan) : null;
    const res = await saveTrip(input, (row) => supabase.from("trips").insert({ ...row, id, ...(cover ? { cover_path: cover } : {}) } as never));
    if (res === "needs013") return { ok: false, error: MIGRATION_013() };
    must(res);
    try {
      if (more.budgetLines.length) {
        const settings = (await supabase.from("settings").select("base_currency").maybeSingle()).data;
        const currency = settings?.base_currency ?? "USD";
        plan.expenses.push(
          ...more.budgetLines.map((l) => ({ id: crypto.randomUUID(), trip_id: id, date: trip.start_date ?? today, title: null, category: l.category, kind: "planned", amount: l.amount, currency, fx_rate: 1, amount_base: l.amount })),
        );
      }
      await insertPlan(supabase, plan);
      if (more.defaultPacking) await insertPackingRows(supabase, defaultPacking().map((item, i) => ({ ...item, trip_id: id, order_index: i })));
    } catch (e) {
      await discardTrip(supabase, id, plan);
      throw e;
    }
    // Focus the new trip everywhere.
    (await cookies()).set(ACTIVE_TRIP_COOKIE, id, { path: "/", maxAge: 31536000, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
    refreshAll();
    const bare = (rows: Record<string, unknown>[]) => rows.filter((r) => !r.cover_path).slice(0, 30).map((r) => String(r.id));
    return ok({ id, countryIds: bare(plan.countries), cityIds: bare(plan.cities) });
  } catch (e) {
    return fail(e);
  }
}

/** The form values for "Copy from existing trip": the same dates Duplicate would give, and the same route. */
export async function tripBlueprint(id: string): Promise<ActionResult<{ title: string; description: string; start_date: string; end_date: string; total_budget: number | null; travellers: number | null; stops: DraftStop[] }>> {
  try {
    const { supabase } = await requireUser();
    const source = await loadCopySource(supabase, z.uuid().parse(id));
    const dates = duplicateDates(source);
    const { title, description, total_budget, travellers } = source.trip;
    return ok({
      title: `${title.slice(0, 113)} (copy)`,
      description: description ?? "",
      start_date: dates.start_date ?? "",
      end_date: dates.end_date ?? "",
      total_budget,
      travellers: travellers ?? null,
      stops: stopsOf(source),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function updateTrip(id: string, input: TripInput): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tripId = z.uuid().parse(id);
    const res = await saveTrip(input, (row) => supabase.from("trips").update(row as never).eq("id", tripId));
    if (res === "needs013") return { ok: false, error: MIGRATION_013() };
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTrip(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tripId = z.uuid().parse(id);
    await cleanupTrips(supabase, [tripId]);
    // Links to this trip, or to its memories, end with it.
    const memories = must(await supabase.from("memories").select("id").eq("trip_id", tripId));
    must(await supabase.from("shares").delete().in("target_id", [tripId, ...memories.map((m) => m.id)]));
    must(await supabase.from("trips").delete().eq("id", tripId));
    const store = await cookies();
    if (store.get(ACTIVE_TRIP_COOKIE)?.value === tripId) store.delete(ACTIVE_TRIP_COOKIE);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** A copy of the trip's plan, starting a year later. */
export async function duplicateTrip(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const source = await loadCopySource(supabase, z.uuid().parse(id));
    const { start_date, end_date, offset } = duplicateDates(source);
    const copyId = crypto.randomUUID();
    const plan = planTrip({ tripId: copyId, start: start_date, end: end_date, stops: stopsOf(source), source, offset, makeId: () => crypto.randomUUID(), today: todayIso() });
    const { title, description, total_budget, travellers } = source.trip;
    const cover = copiedCover(source, copyId, plan);
    must(
      await supabase.from("trips").insert({
        id: copyId,
        title: `${title.slice(0, 113)} (copy)`,
        description,
        total_budget,
        status: source.trip.status === "dreaming" ? "dreaming" : "planning",
        start_date,
        end_date,
        cover_path: cover,
        ...(travellers != null ? { travellers } : {}),
      }),
    );
    try {
      await insertPlan(supabase, plan);
    } catch (e) {
      await discardTrip(supabase, copyId, plan);
      throw e;
    }
    refreshAll();
    return ok({ id: copyId });
  } catch (e) {
    return fail(e);
  }
}

export async function setTripDream(id: string, dream: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    // "planning" is enough: the status shown follows the trip's dates.
    must(await supabase.from("trips").update({ status: z.boolean().parse(dream) ? "dreaming" : "planning" }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function setTripArchived(id: string, archived: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tripId = z.uuid().parse(id);
    const res = await supabase.from("trips").update({ archived_at: z.boolean().parse(archived) ? new Date().toISOString() : null }).eq("id", tripId);
    if (isMissingSchema(res.error)) return { ok: false, error: MIGRATION_015() };
    must(res);
    // An archived trip should not stay in focus.
    const store = await cookies();
    if (archived && store.get(ACTIVE_TRIP_COOKIE)?.value === tripId) store.delete(ACTIVE_TRIP_COOKIE);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Ticks a countdown task for a trip, or unticks it. */
export async function setCountdownTask(tripId: string, taskId: string, done: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripId);
    const task = z.enum(COUNTDOWN_TASKS.map((t) => t.id)).parse(taskId);
    const read = await supabase.from("trips").select("countdown_done").eq("id", id).single();
    if (isMissingSchema(read.error)) throw new Error(MIGRATION_011());
    const others = must(read).countdown_done.filter((t) => t !== task);
    must(await supabase.from("trips").update({ countdown_done: z.boolean().parse(done) ? [...others, task] : others }).eq("id", id));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
