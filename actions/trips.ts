"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tripSchema, type TripInput } from "@/lib/validation";
import { cleanupTrips } from "@/lib/entities";
import { fail, isMissingSchema, MIGRATION_011, must, ok, refreshAll } from "@/actions/_util";
import { COUNTDOWN_TASKS } from "@/lib/countdown-tasks";
import { cookies } from "next/headers";
import { ACTIVE_TRIP_COOKIE } from "@/lib/config";
import type { ActionResult } from "@/lib/types";

export async function createTrip(input: TripInput): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const data = tripSchema.parse(input);
    const row = must(await supabase.from("trips").insert(data).select("id").single());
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
    const data = tripSchema.parse(input);
    must(await supabase.from("trips").update(data).eq("id", z.uuid().parse(id)));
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
