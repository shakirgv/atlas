import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { coverQueries, findCover, isAllowedImageUrl, isUnsplashDownloadLocation, storeCover } from "@/lib/cover";

const body = z.object({
  kind: z.enum(["trip", "country", "city", "place"]),
  id: z.uuid(),
  /** Optional explicit query (otherwise derived from the entity). */
  query: z.string().trim().min(1).max(200).optional(),
  /** Phase 2 picker: a specific image from an allowed host (Wikimedia, Unsplash, Foursquare). */
  candidate: z
    .object({
      url: z.url(),
      thumb: z.string().optional(),
      title: z.string().max(300),
      attribution: z.string().max(600),
      /** Unsplash's download-tracking URL; only api.unsplash.com/photos/{id}/download is accepted. */
      downloadLocation: z.url().optional(),
    })
    .optional(),
  /** Skip when the entity already has a cover (auto-fetch on create). */
  onlyIfEmpty: z.boolean().optional(),
});

const TABLE = { trip: "trips", country: "trip_countries", city: "cities", place: "places" } as const;

/** POST /api/cover — find a cover photo for an entity (see lib/cover-sources.ts for the order) and store it. */
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const input = body.parse(await req.json());
    const { supabase, user } = auth;
    if (input.onlyIfEmpty) {
      const { data } = await supabase.from(TABLE[input.kind]).select("cover_path").eq("id", input.id).maybeSingle();
      if (!data) return NextResponse.json({ error: tr("errors.notFound") }, { status: 404 });
      if (data.cover_path) return NextResponse.json({ ok: true, skipped: true });
    }
    let candidate = input.candidate ?? null;
    if (candidate) {
      if (!isAllowedImageUrl(candidate.url)) return NextResponse.json({ error: tr("errors.imageHostNotAllowed") }, { status: 400 });
      if (candidate.downloadLocation && !isUnsplashDownloadLocation(candidate.downloadLocation)) {
        return NextResponse.json({ error: tr("errors.downloadLinkNotAllowed") }, { status: 400 });
      }
      candidate = { ...candidate, thumb: candidate.thumb ?? candidate.url };
    } else {
      const derived = await coverQueries(supabase, input.kind, input.id);
      if (!derived) return NextResponse.json({ error: tr("errors.notFound") }, { status: 404 });
      candidate = await findCover(input.query ? { ...derived, queries: [input.query, ...derived.queries], label: input.query } : derived);
    }
    if (!candidate) return NextResponse.json({ ok: false, found: false });
    const stored = await storeCover(supabase, user.id, input.kind, input.id, { ...candidate, thumb: candidate.thumb ?? candidate.url });
    return NextResponse.json({ ok: true, found: true, path: stored.path });
  } catch (e) {
    return apiError(e, 502);
  }
}
