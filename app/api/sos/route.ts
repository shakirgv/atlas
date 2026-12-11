import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { loadSosData } from "@/lib/server/sos-data";

const params = z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("errors.server.sos.useYyyyMmDd") }) });

/**
 * GET /api/sos?today=YYYY-MM-DD: the SOS page's data for the current, next and last real trips.
 * Nothing PIN-locked is in it. The service worker keeps the last good copy for use offline.
 */
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const { today } = params.parse({ today: new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10) });
    const data = await loadSosData(auth.supabase, today);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e, 500);
  }
}
