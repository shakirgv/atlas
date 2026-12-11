import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isMissingSchema } from "@/actions/_util";
import { shiftIso, todayIso } from "@/lib/dates";
import { hasTicketmaster, searchTicketmaster, syncTripHolidays } from "@/lib/server/events";
import { MIGRATION_031 } from "@/lib/server/inspiration";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { withRecipientText } from "@/i18n/locale";
import type { ServerSupabase } from "@/lib/supabase/server";

export const maxDuration = 120;

/** Trips starting within this many days (or under way) get their holidays and Ticketmaster events refreshed. */
const AHEAD_DAYS = 60;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * GET /api/cron/events — daily (vercel.json). For trips starting in the next 60 days or under way: syncs public
 * holidays and, with TICKETMASTER_API_KEY, searches each city (12-hour cache, so a search I just ran isn't repeated).
 * Found events are only Suggested: nothing is added to an itinerary or booked.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isSharingEnabled()) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  const admin = createAdminClient() as unknown as ServerSupabase;
  const today = todayIso();
  const started = Date.now();
  try {
    const { data: trips, error } = await admin.from("trips").select("id, user_id, start_date, end_date").eq("is_sample", false).not("start_date", "is", null).lte("start_date", shiftIso(today, AHEAD_DAYS)).gte("end_date", today);
    if (error) throw error;
    const result = { trips: trips?.length ?? 0, holidaysFailed: 0, cities: 0, events: 0, failed: 0 };
    for (const t of trips ?? []) {
      if (Date.now() - started > 90_000) break;
      // Text saved for this trip is in its owner's language.
      await withRecipientText(admin, t.user_id, async () => {
        await syncTripHolidays(admin, t.user_id, t.id, { force: true }).catch(() => void result.holidaysFailed++);
        if (!hasTicketmaster()) return;
        const { data: cities } = await admin.from("cities").select("id, trip_countries!inner(trip_id)").eq("trip_countries.trip_id", t.id);
        for (const c of cities ?? []) {
          if (Date.now() - started > 90_000) break;
          result.cities++;
          try {
            result.events += (await searchTicketmaster(admin, t.user_id, c.id)).added;
          } catch {
            result.failed++;
          }
        }
      });
    }
    console.info("[events]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (e) {
    if (isMissingSchema(e as { code?: string })) return NextResponse.json({ error: MIGRATION_031() }, { status: 503 });
    console.error("[events] failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
