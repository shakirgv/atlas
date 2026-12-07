"use server";
import { requireUser } from "@/lib/auth";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { enrichmentStatus, MIGRATION_008, runEnrichment, type EnrichmentStatus } from "@/lib/server/enrichment";
import { fail, isMissingSchema, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

const NO_KEY = "Background enrichment needs SUPABASE_SERVICE_ROLE_KEY on the server.";

const explain = (e: unknown) => (isMissingSchema(e as { code?: string }) ? fail(new Error(MIGRATION_008)) : fail(e));

/** Counts, today's provider usage and the items that need a manual fix. */
export async function loadEnrichmentStatus(): Promise<ActionResult<EnrichmentStatus>> {
  try {
    const { user } = await requireUser();
    if (!isSharingEnabled()) return fail(new Error(NO_KEY));
    return ok(await enrichmentStatus(createAdminClient(), user.id));
  } catch (e) {
    return explain(e);
  }
}

/** "Run a batch now": one batch of the signed-in person's rows, within the same daily caps as the cron. */
export async function runEnrichmentNow(): Promise<ActionResult<Awaited<ReturnType<typeof runEnrichment>>>> {
  try {
    const { user } = await requireUser();
    if (!isSharingEnabled()) return fail(new Error(NO_KEY));
    return ok(await runEnrichment(createAdminClient(), { userId: user.id, budgetMs: 100_000, maxRounds: 1 }));
  } catch (e) {
    return explain(e);
  }
}
