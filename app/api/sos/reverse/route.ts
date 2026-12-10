import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { tomtomReverse } from "@/lib/geocode";

const params = z.object({
  lat: z.coerce.number<string>().min(-90).max(90),
  lng: z.coerce.number<string>().min(-180).max(180),
});

/** GET /api/sos/reverse?lat=&lng=: the nearest address (TomTom). Not stored, logged or cached. */
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return NextResponse.json({ address: null }, { headers: { "Cache-Control": "private, no-store" } });
  try {
    const sp = new URL(req.url).searchParams;
    const { lat, lng } = params.parse({ lat: sp.get("lat"), lng: sp.get("lng") });
    const address = await tomtomReverse(lat, lng, key).catch(() => null);
    return NextResponse.json({ address }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e);
  }
}
