import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { searchPlaces, type GeoProvider, type GeoResult } from "@/lib/geocode";

export type { GeoResult };

const params = z.object({
  q: z.string().trim().min(2).max(200),
  layer: z.enum(["city", "any"]).default("any"),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
  lat: z.coerce.number<string>().min(-90).max(90).optional(),
  lng: z.coerce.number<string>().min(-180).max(180).optional(),
  poi: z.enum(["1"]).optional(),
});

const cache = new Map<string, { at: number; results: GeoResult[]; provider: GeoProvider | null }>();
const TTL = 1000 * 60 * 60 * 24;

/** GET /api/geocode?q=&layer=city&country=JP&lat=&lng= — TomTom, with Photon → Nominatim as the fallback. */
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const sp = new URL(req.url).searchParams;
    const input = params.parse({
      q: sp.get("q"),
      layer: sp.get("layer") ?? undefined,
      country: sp.get("country") ?? undefined,
      lat: sp.get("lat") ?? undefined,
      lng: sp.get("lng") ?? undefined,
      poi: sp.get("poi") ?? undefined,
    });
    const key = JSON.stringify(input).toLowerCase();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ results: hit.results, provider: hit.provider });

    const out = await searchPlaces({ ...input, poi: input.poi === "1" }, { tomtomKey: process.env.TOMTOM_API_KEY });
    if (out.error) return NextResponse.json({ results: [], error: out.error, provider: null }, { status: 200 });
    cache.set(key, { at: Date.now(), results: out.results, provider: out.provider });
    return NextResponse.json({ results: out.results, provider: out.provider });
  } catch (e) {
    return apiError(e);
  }
}
