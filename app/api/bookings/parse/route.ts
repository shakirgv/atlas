import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/server/api";
import { extract } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { MAX_PARSE_CHARS, PARSE_INSTRUCTIONS, parsedBookingSchema } from "@/lib/booking-parse";

const body = z.object({ text: z.string().trim().min(10, { error: () => tr("errors.server.parse.pasteTheConfirmationTextFirst") }).max(MAX_PARSE_CHARS, { error: () => tr("errors.server.parse.thatSTooLongPaste") }) });

/**
 * POST /api/bookings/parse { text } → { booking } | { error, code }.
 * Only the pasted text goes to the model, with no other user data. The text is never logged or stored;
 * only token counts are recorded (ai_usage). Nothing is saved here: the form shows the result for review.
 */
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  let text: string;
  try {
    text = body.parse(await req.json()).text;
  } catch (e) {
    const message = e instanceof z.ZodError ? (e.issues[0]?.message ?? "Invalid input") : "Invalid input";
    return NextResponse.json({ error: message, code: "invalid" }, { status: 400 });
  }
  try {
    const booking = await extract(auth.supabase, { text }, parsedBookingSchema, { feature: "booking_parse", instructions: PARSE_INSTRUCTIONS });
    return NextResponse.json({ booking });
  } catch (e) {
    // AiError messages are written for the UI and never contain the pasted text.
    if (e instanceof AiError) return NextResponse.json({ error: e.message, code: e.code }, { status: 200 });
    console.error("[bookings/parse] failed", e instanceof Error ? e.name : typeof e);
    return NextResponse.json({ error: tr("errors.server.parse.couldnTReadThatConfirmation"), code: "failed" }, { status: 200 });
  }
}
