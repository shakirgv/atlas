import "server-only";
import { cookies } from "next/headers";
import type { ServerSupabase } from "@/lib/supabase/server";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";

/**
 * First sign-in on an account with no saved language: the language chosen on the login page (the cookie)
 * becomes the account's, so emails and other devices start in it. Never overrides a saved choice,
 * never stops a sign-in (before migration 035 or the two-factor step it quietly does nothing).
 */
export async function adoptCookieLocale(supabase: ServerSupabase, userId: string) {
  try {
    const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
    if (!isLocale(cookie)) return;
    const { data, error } = await supabase.from("settings").select("locale").eq("user_id", userId).maybeSingle();
    if (error || data?.locale) return;
    await supabase.from("settings").upsert({ user_id: userId, locale: cookie }, { onConflict: "user_id" });
  } catch {
    // Never stops a sign-in.
  }
}
