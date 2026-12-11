import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { createTranslator } from "next-intl";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_LOCALE, isAppLocale, isDev, isLocale, LOCALE_COOKIE, matchAcceptLanguage, PSEUDO_LOCALE, VIEWER_LOCALE_HEADER, type AppLocale, type Locale } from "./config";
import { loadMessages } from "./messages";

type Db = SupabaseClient<Database>;

/** The locale saved in a settings row, or null (none saved, or migration 035 not run yet). */
async function readSavedLocale(db: Db, userId?: string): Promise<Locale | null> {
  try {
    const q = db.from("settings").select("locale");
    const { data, error } = await (userId ? q.eq("user_id", userId) : q).maybeSingle();
    if (error) return null;
    const value = (data as { locale?: unknown } | null)?.locale;
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

/** The signed-in user's saved interface language, once per request. */
export const getSavedLocale = cache(async (): Promise<Locale | null> => {
  if (!isSupabaseConfigured) return null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims?.sub) return null;
    return readSavedLocale(supabase);
  } catch {
    return null;
  }
});

/**
 * The locale of this request, outside the marketing segment:
 * saved preference → NEXT_LOCALE cookie → Accept-Language → English. Share pages skip the saved preference.
 */
export const resolveRequestLocale = cache(async (): Promise<AppLocale> => {
  const [h, store] = await Promise.all([headers(), cookies()]);
  const cookie = store.get(LOCALE_COOKIE)?.value;
  // The pseudo-locale is a development tool chosen on this device only.
  if (isDev && cookie === PSEUDO_LOCALE) return PSEUDO_LOCALE;
  if (h.get(VIEWER_LOCALE_HEADER) !== "1") {
    const saved = await getSavedLocale();
    if (saved) return saved;
  }
  if (isAppLocale(cookie)) return cookie;
  return matchAcceptLanguage(h.get("accept-language")) ?? DEFAULT_LOCALE;
});

/**
 * Server-side text for someone who isn't the current request (emails, scheduled notifications, exports
 * made by a job): their saved locale from the database, never a cookie.
 */
export async function getRecipientLocale(db: Db, userId: string): Promise<Locale> {
  return (await readSavedLocale(db, userId)) ?? DEFAULT_LOCALE;
}

/** A translator for a given locale outside a request's own language (see getRecipientLocale). */
export async function getTranslatorFor(locale: AppLocale) {
  const messages = await loadMessages(locale);
  return createTranslator({ locale, messages });
}
