import { NextResponse } from "next/server";
import { BUCKETS } from "@/lib/config";
import { loadPlanShare } from "@/lib/server/plan-share-data";
import { createAdminClient } from "@/lib/supabase/admin";

const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** The one picture of a shared plan. The token is checked on every request, so no link to the file leaks. */
export async function GET(_req: Request, { params }: RouteContext<"/share/[token]/cover">) {
  const { token } = await params;
  const found = await loadPlanShare(token);
  if (!found?.coverPath) return notFound();
  const { data, error } = await createAdminClient().storage.from(BUCKETS.photos).download(found.coverPath);
  if (error || !data) return notFound();
  return new NextResponse(data.stream(), { headers: { "Content-Type": data.type || "image/webp", "Cache-Control": "private, max-age=300" } });
}
