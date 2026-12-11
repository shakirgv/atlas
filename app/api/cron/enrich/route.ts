import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isMissingSchema } from "@/actions/_util";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { MIGRATION_008, runEnrichment } from "@/lib/server/enrichment";

/** Vercel's ceiling for a function on every plan with Fluid compute; the run itself stops at ~4 minutes. */
export const maxDuration = 300;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * GET /api/cron/enrich — called by Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 * Fills missing place coordinates and covers in small batches under each provider's daily cap.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isSharingEnabled()) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  try {
    const result = await runEnrichment(createAdminClient(), { budgetMs: 240_000 });
    console.info("[enrich]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (e) {
    if (isMissingSchema(e as { code?: string })) return NextResponse.json({ error: MIGRATION_008() }, { status: 503 });
    console.error("[enrich] failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
