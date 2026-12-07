import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { commonsCandidates, coverQueries, pickerCandidates } from "@/lib/cover";

const params = z.object({
  kind: z.enum(["trip", "country", "city", "place"]),
  id: z.uuid(),
  q: z.string().trim().max(200).optional(),
});

/** GET /api/cover/candidates — cover picker candidates from the entity's sources, best first (up to 12). */
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const url = new URL(req.url);
    const input = params.parse({ kind: url.searchParams.get("kind"), id: url.searchParams.get("id"), q: url.searchParams.get("q") || undefined });
    const derived = await coverQueries(auth.supabase, input.kind, input.id);
    if (!derived) {
      // Unknown entity: a typed search still works on Commons, as before.
      if (!input.q) return NextResponse.json({ candidates: [] });
      return NextResponse.json({ query: input.q, candidates: await commonsCandidates(input.q) });
    }
    const candidates = await pickerCandidates(derived, input.q);
    return NextResponse.json({ query: input.q ?? derived.label, candidates });
  } catch (e) {
    return apiError(e, 502);
  }
}
