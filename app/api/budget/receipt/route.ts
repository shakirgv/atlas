import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/server/api";
import { extract } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { MAX_RECEIPT_BASE64, parsedReceiptSchema, RECEIPT_INSTRUCTIONS, RECEIPT_MEDIA_TYPES } from "@/lib/receipt-parse";

const body = z.object({
  mediaType: z.enum(RECEIPT_MEDIA_TYPES),
  base64: z.string().min(100, { error: () => tr("errors.server.receipt.pickAPhotoOfThe") }).max(MAX_RECEIPT_BASE64, { error: () => tr("errors.server.receipt.thatImageIsTooLarge") }),
});

/**
 * POST /api/budget/receipt { mediaType, base64 } → { receipt } | { error, code }.
 * Only the image goes to the model, with no other user data. It is never logged or stored here (the form
 * attaches it as the receipt only when the person saves); only token counts are recorded (ai_usage).
 */
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  let input: z.infer<typeof body>;
  try {
    input = body.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? (e.issues[0]?.message ?? "Invalid input") : "Invalid input";
    return NextResponse.json({ error: message, code: "invalid" }, { status: 400 });
  }
  try {
    const receipt = await extract(auth.supabase, { images: [{ mediaType: input.mediaType, base64: input.base64 }] }, parsedReceiptSchema, { feature: "receipt_scan", instructions: RECEIPT_INSTRUCTIONS });
    return NextResponse.json({ receipt });
  } catch (e) {
    // AiError messages are written for the UI and never contain the image.
    if (e instanceof AiError) return NextResponse.json({ error: e.message, code: e.code }, { status: 200 });
    console.error("[budget/receipt] failed", e instanceof Error ? e.name : typeof e);
    return NextResponse.json({ error: tr("errors.server.receipt.couldnTReadThatReceipt"), code: "failed" }, { status: 200 });
  }
}
