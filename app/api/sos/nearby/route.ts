import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { HELP_CATEGORIES, tomtomNearby, type HelpKind, type NearbyResult } from "@/lib/geocode";

const params = z.object({
  lat: z.coerce.number<string>().min(-90).max(90),
  lng: z.coerce.number<string>().min(-180).max(180),
});

/**
 * GET /api/sos/nearby?lat=&lng=: the nearest hospitals, pharmacies and police stations (TomTom).
 * The position is passed on to TomTom and dropped: it is not stored, logged or cached here.
 */
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return NextResponse.json({ error: tr("errors.server.nearby.nearbySearchNeedsTheTomtom") }, { status: 503 });
  try {
    const sp = new URL(req.url).searchParams;
    const { lat, lng } = params.parse({ lat: sp.get("lat"), lng: sp.get("lng") });
    const kinds = Object.keys(HELP_CATEGORIES) as HelpKind[];
    const lists = await Promise.all(kinds.map((k) => tomtomNearby(k, lat, lng, key).catch(() => [] as NearbyResult[])));
    return NextResponse.json({ results: Object.fromEntries(kinds.map((k, i) => [k, lists[i]])) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e);
  }
}
