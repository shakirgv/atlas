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
import type { TranslatorBox } from "@/lib/i18n";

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

type BoxStore = { enterWith(box: TranslatorBox): void };

/**
 * Gives the rest of this server action or API request its own `tr` (lib/i18n), in the request's language.
 * Call it before the caller's first `await` (requireUser and apiUser do): the box is entered synchronously,
 * so the caller's later steps see it, and it is filled once the locale and messages are loaded. Await the
 * returned promise before any text is made. Without the store (tests, edge runtime) it does nothing.
 */
export function bindRequestTranslator(): Promise<void> {
  const store = (globalThis as { __atlasTrStore?: BoxStore }).__atlasTrStore;
  if (!store) return Promise.resolve();
  const box: TranslatorBox = { t: null };
  store.enterWith(box);
  return (async () => {
    try {
      const locale = await resolveRequestLocale();
      box.t = createTranslator({ locale, messages: await loadMessages(locale) });
    } catch {
      // Outside a request (no headers) the page's translator or the English fallback stays in effect.
    }
  })();
}

/**
 * The interface language of this request in English words ("Azerbaijani"), for AI prompts: free text the model
 * writes for the owner (notes, descriptions, chat when the message's own language is unclear) uses it.
 */
export async function aiLanguageName(): Promise<string> {
  try {
    const locale = await resolveRequestLocale();
    if (locale === PSEUDO_LOCALE) return "English";
    return new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? "English";
  } catch {
    return "English";
  }
}

type RunStore = { run<R>(box: TranslatorBox, fn: () => R): R };

/**
 * Runs a job's work for one user (cron, background enrichment) with `tr` in that user's saved language,
 * so any text it stores or sends is theirs, not the server's. Without the store it just runs `fn`.
 */
export async function withRecipientText<R>(db: Db, userId: string, fn: () => Promise<R>): Promise<R> {
  const store = (globalThis as { __atlasTrStore?: RunStore }).__atlasTrStore;
  if (!store) return fn();
  const locale = await getRecipientLocale(db, userId);
  const box: TranslatorBox = { t: createTranslator({ locale, messages: await loadMessages(locale) }) };
  return store.run(box, fn);
}
