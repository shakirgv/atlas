"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tripSchema, type TripInput } from "@/lib/validation";
import { cleanupTrips } from "@/lib/entities";
import { fail, isMissingSchema, MIGRATION_011, MIGRATION_013, must, ok, refreshAll } from "@/actions/_util";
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

export async function createTrip(input: TripInput): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const res = await saveTrip(input, (row) => supabase.from("trips").insert(row as never).select("id").single());
    if (res === "needs013") return { ok: false, error: MIGRATION_013 };
    const row = must(res);
    // Focus the new trip everywhere.
    (await cookies()).set(ACTIVE_TRIP_COOKIE, row.id, { path: "/", maxAge: 31536000, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}

export async function updateTrip(id: string, input: TripInput): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const tripId = z.uuid().parse(id);
    const res = await saveTrip(input, (row) => supabase.from("trips").update(row as never).eq("id", tripId));
    if (res === "needs013") return { ok: false, error: MIGRATION_013 };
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

/** Ticks a countdown task for a trip, or unticks it. */
export async function setCountdownTask(tripId: string, taskId: string, done: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = z.uuid().parse(tripId);
    const task = z.enum(COUNTDOWN_TASKS.map((t) => t.id)).parse(taskId);
    const read = await supabase.from("trips").select("countdown_done").eq("id", id).single();
    if (isMissingSchema(read.error)) throw new Error(MIGRATION_011);
    const others = must(read).countdown_done.filter((t) => t !== task);
    must(await supabase.from("trips").update({ countdown_done: z.boolean().parse(done) ? [...others, task] : others }).eq("id", id));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
