"use server";
import { tr } from "@/lib/i18n";
import { cookies, headers } from "next/headers";
import { createRateLimiter } from "@/lib/share";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { checkEmergencyCode, emergencyCookie, EMERGENCY_SESSION_MINUTES, findEmergencyLink } from "@/lib/server/emergency";

export type CodeState = { error: string } | { ok: true } | undefined;

// A second, per-address limit on top of the per-link one in the database.
const perAddress = createRateLimiter(20, 15 * 60_000);

/** The visitor's 6-digit code. Nothing is said about whether the link exists beyond "not available". */
export async function enterEmergencyCode(_prev: CodeState, form: FormData): Promise<CodeState> {
  const token = String(form.get("token") ?? "");
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!perAddress(ip)) return { error: tr("documents.emergency.visitor.tooManyNetwork") };
  if (!isSharingEnabled()) return { error: tr("documents.emergency.visitor.unavailable") };
  const admin = createAdminClient();
  const found = await findEmergencyLink(admin, token);
  if (found.kind !== "open") return { error: tr("documents.emergency.visitor.expired") };
  const res = await checkEmergencyCode(admin, found.link, code);
  if (!res.ok) {
    if (res.reason === "paused") return { error: tr("documents.emergency.visitor.paused") };
    if (res.reason === "unavailable") return { error: tr("documents.emergency.visitor.unavailable") };
    return { error: tr("documents.emergency.visitor.wrongCode") };
  }
  (await cookies()).set(emergencyCookie(found.link.id), res.session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: `/emergency/${token}`,
    maxAge: EMERGENCY_SESSION_MINUTES * 60,
  });
  return { ok: true };
}
