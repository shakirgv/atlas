"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { enrichmentStatus, MIGRATION_008, runEnrichment, type EnrichmentStatus, type FailedItem } from "@/lib/server/enrichment";
import { fail, isMissingSchema, MIGRATION_028, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

const NO_KEY = "Background enrichment needs SUPABASE_SERVICE_ROLE_KEY on the server.";

const explain = (e: unknown) => (isMissingSchema(e as { code?: string }) ? fail(new Error(MIGRATION_008())) : fail(e));

/** The trip must be mine: row level security only finds my own rows. */
async function ownTrip(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], tripId: string | null) {
  if (!tripId) return null;
  const id = z.uuid().parse(tripId);
  must(await supabase.from("trips").select("id").eq("id", id).single());
  return id;
}

/** Counts, today's provider usage and the items that need a manual fix, for one trip or all of them. */
export async function loadEnrichmentStatus(tripId: string | null = null): Promise<ActionResult<EnrichmentStatus>> {
  try {
    const { supabase, user } = await requireUser();
    if (!isSharingEnabled()) return fail(new Error(NO_KEY));
    const id = await ownTrip(supabase, tripId);
    return ok(await enrichmentStatus(createAdminClient(), user.id, id));
  } catch (e) {
    return explain(e);
  }
}

/**
 * "Run a batch now" (and the trip menu's "Enrich this trip"): one batch of this scope's rows, within the
 * same daily caps as the hourly job. Only empty values are filled.
 */
export async function runEnrichmentNow(tripId: string | null = null): Promise<ActionResult<Awaited<ReturnType<typeof runEnrichment>>>> {
  try {
    const { supabase, user } = await requireUser();
    if (!isSharingEnabled()) return fail(new Error(NO_KEY));
    const id = await ownTrip(supabase, tripId);
    const res = await runEnrichment(createAdminClient(), { userId: user.id, tripIds: id ? [id] : undefined, budgetMs: 100_000, maxRounds: 1 });
    refreshAll();
    return ok(res);
  } catch (e) {
    return explain(e);
  }
}

const TABLE = { country: "trip_countries", city: "cities", place: "places" } as const;

/** "Ignore": the item is never tried again and leaves "Needs a manual fix". Undo puts it back. */
export async function ignoreEnrichmentItem(kind: FailedItem["kind"], id: string, ignore = true): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const rid = z.uuid().parse(id);
    const k = z.enum(["place-coords", "country", "city", "place"]).parse(kind);
    const res =
      k === "place-coords"
        ? await supabase.from("places").update({ geocode_status: ignore ? "ignored" : "not_found" }).eq("id", rid)
        : await supabase.from(TABLE[k]).update({ cover_status: ignore ? "ignored" : "not_found" }).eq("id", rid);
    // Before 028_settings.sql the status can't be "ignored".
    if (res.error?.code === "23514") throw new Error(MIGRATION_028());
    must(res);
    return ok();
  } catch (e) {
    return fail(e);
  }
}
