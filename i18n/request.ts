import { getRequestConfig } from "next-intl/server";
import { setFormatLocale } from "@/lib/format";
import { setTranslator } from "@/lib/i18n";
import { isDev, isLocale, type AppLocale } from "./config";
import { resolveRequestLocale } from "./locale";
import { loadMessages } from "./messages";

/**
 * next-intl's per-request configuration. App and share pages have no locale in the URL, so the locale is
 * resolved here (see resolveRequestLocale); only the marketing segment passes one, through the proxy.
 */
export default getRequestConfig(async ({ requestLocale, locale: explicit }) => {
  const fromSegment = explicit ?? (await requestLocale);
  const locale: AppLocale = isLocale(fromSegment) ? fromSegment : await resolveRequestLocale();
  // The shared formatting module (dates, numbers, units) follows the same locale on the server.
  setFormatLocale(locale);
  const messages = await loadMessages(locale);
  setTranslator(locale, messages);
  return {
    locale,
    messages,
    onError(error) {
      // Missing keys fall back to English before they get here; anything left is a bug worth seeing in development.
      if (isDev) console.warn(`[i18n] ${error.message}`);
    },
    getMessageFallback({ namespace, key }) {
      return [namespace, key].filter(Boolean).join(".");
    },
  };
});
