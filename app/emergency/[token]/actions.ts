"use server";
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
  if (!perAddress(ip)) return { error: "Too many tries from this network. Try again in 15 minutes." };
  if (!isSharingEnabled()) return { error: "This link is not available." };
  const admin = createAdminClient();
  const found = await findEmergencyLink(admin, token);
  if (found.kind !== "open") return { error: "This link has expired or was revoked." };
  const res = await checkEmergencyCode(admin, found.link, code);
  if (!res.ok) {
    if (res.reason === "paused") return { error: "Too many wrong codes. This link is paused for 15 minutes." };
    if (res.reason === "unavailable") return { error: "This link is not available." };
    return { error: "That code is not correct." };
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
