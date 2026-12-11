import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BUCKETS } from "@/lib/config";
import { fmtDate, todayIso } from "@/lib/dates";
import { logDocumentEvent } from "@/lib/server/document-events";
import { emergencyCookie, findEmergencyLink, sessionValid } from "@/lib/server/emergency";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { canWatermarkOnServer, imageToWatermarkedPdf, watermarkPdf } from "@/lib/watermark";

const NO_STORE = { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const refuse = (status = 404) => new NextResponse("Not available", { status, headers: NO_STORE });

/**
 * One document from an emergency link, as a watermarked PDF made on request. The original file never
 * leaves storage as it is, and every request is checked: link open, code entered (session), document on the link.
 */
export async function GET(_req: Request, { params }: RouteContext<"/emergency/[token]/file/[docId]">) {
  const t = await getTranslations();
  const { token, docId } = await params;
  if (!isSharingEnabled()) return refuse();
  const admin = createAdminClient();
  const found = await findEmergencyLink(admin, token);
  if (found.kind !== "open") return refuse(410);
  const { link } = found;
  if (!sessionValid(link, (await cookies()).get(emergencyCookie(link.id))?.value)) return refuse(401);
  if (!link.document_ids.includes(docId)) return refuse();
  const { data: doc } = await admin.from("documents").select("id, title, file_path, mime_type").eq("id", docId).eq("user_id", link.user_id).maybeSingle();
  if (!doc?.file_path || !canWatermarkOnServer(doc.mime_type)) return refuse();
  const { data: file, error } = await admin.storage.from(BUCKETS.documents).download(doc.file_path);
  if (error || !file) return refuse();
  const text = `Emergency copy · ${fmtDate(todayIso())}`;
  let pdf: Uint8Array;
  try {
    const bytes = await file.arrayBuffer();
    pdf = doc.mime_type === "application/pdf" ? await watermarkPdf(bytes, text) : await imageToWatermarkedPdf(bytes, doc.mime_type!, text);
  } catch {
    return refuse(422);
  }
  await logDocumentEvent(admin, { documentId: doc.id, title: doc.title, action: "emergency_opened", detail: t("documents.history.events.emergency_opened"), userId: link.user_id });
  return new NextResponse(pdf as BodyInit, {
    headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="emergency-copy.pdf"', "X-Content-Type-Options": "nosniff" },
  });
}
