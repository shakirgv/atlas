"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";
import { isMissingSchema } from "@/actions/_util";
import { isAppLocale, isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "@/i18n/config";

export type ChangeLocaleResult = { ok: true; migrationPending: boolean } | { ok: false };

async function setCookie(locale: string) {
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, { path: "/", maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
}

/**
 * Changes the interface language: always this device's cookie, and with `save` the signed-in user's
 * settings row too (so emails and other devices follow). Before migration 035 runs, the cookie alone
 * carries it and the answer says the migration is pending. The page re-renders in place.
 */
export async function changeLocale(locale: string, opts: { save?: boolean } = {}): Promise<ChangeLocaleResult> {
  if (!isAppLocale(locale)) return { ok: false };
  await setCookie(locale);
  let migrationPending = false;
  // The pseudo-locale is a development tool: never saved to the account.
  if (opts.save && isLocale(locale) && isSupabaseConfigured) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getClaims();
      const userId = data?.claims?.sub;
      if (userId) {
        const { error } = await supabase.from("settings").upsert({ user_id: userId, locale }, { onConflict: "user_id" });
        if (error) migrationPending = isMissingSchema(error);
      }
    } catch {
      // The cookie is set; the page still changes language.
    }
  }
  revalidatePath("/", "layout");
  return { ok: true, migrationPending };
}
