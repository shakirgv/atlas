"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";
import { safeNextPath } from "@/lib/utils";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { logActivity } from "@/lib/server/activity";
import { deviceLabel, sessionIdOf } from "@/lib/user-agent";
import { adoptCookieLocale } from "@/lib/server/adopt-locale";

const DEVICE_COOKIE = "atlas_device";

/** Remembers where a session started: the country only, and whether this browser had signed in before. */
async function recordSignIn(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, accessToken: string) {
  try {
    const store = await cookies();
    const h = await headers();
    const known = Boolean(store.get(DEVICE_COOKIE)?.value);
    if (!known) store.set(DEVICE_COOKIE, randomBytes(16).toString("base64url"), { path: "/", maxAge: 60 * 60 * 24 * 730, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
    const country = (h.get("x-vercel-ip-country") ?? "").toUpperCase();
    const sessionId = sessionIdOf(accessToken);
    if (sessionId) await supabase.from("session_meta").upsert({ session_id: sessionId, user_id: userId, country: /^[A-Z]{2}$/.test(country) ? country : null, new_device: !known });
    await logActivity(supabase, userId, { category: "sign_in", action: known ? "Signed in" : "Signed in on a new device", detail: deviceLabel(h.get("user-agent")), newDevice: !known });
  } catch {
    // Never stops a sign-in.
  }
}

// Messages are keys in messages/en.json, translated when the error is returned.
const schema = z.object({
  email: z.email("validation.emailInvalid"),
  password: z.string().min(1, "validation.passwordRequired"),
  next: z.string().optional(),
});

export type SignInState = { error?: string } | undefined;

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const t = await getTranslations();
  if (!isSupabaseConfigured) return { error: t("errors.supabaseNotConfigured") };
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });
  if (!parsed.success) {
    const key = parsed.error.issues[0]?.message;
    return { error: key === "validation.emailInvalid" || key === "validation.passwordRequired" ? t(key) : t("errors.invalidInput") };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) return { error: error.message === "Invalid login credentials" ? t("validation.emailOrPasswordWrong") : error.message };
  if (data.user && data.session) {
    await recordSignIn(supabase, data.user.id, data.session.access_token);
    await adoptCookieLocale(supabase, data.user.id);
  }
  // With two-factor on, the proxy sends this on to the code step.
  redirect(safeNextPath(parsed.data.next));
}

export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  // The browser may still hold recent pages (staleTimes); nothing of this account stays after signing out.
  revalidatePath("/", "layout");
  // Tells the login page to remove this device's offline document copies (a session that merely expired doesn't).
  redirect("/login?signed_out=1");
}
