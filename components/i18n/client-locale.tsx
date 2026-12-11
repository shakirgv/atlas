"use client";
import { useEffect } from "react";
import { useMessages } from "next-intl";
import { setTranslator } from "@/lib/i18n";
import { setFormatLocale } from "@/lib/format";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type AppLocale } from "@/i18n/config";

/**
 * Sets the shared formatting module's locale in the browser before anything below renders, as the request
 * config does on the server, and keeps this device's cookie in step with the locale the server resolved
 * (for example the one saved in Settings on another device).
 */
export function ClientLocale({ locale, children }: { locale: AppLocale; children: React.ReactNode }) {
  const messages = useMessages();
  setFormatLocale(locale);
  setTranslator(locale, messages);
  useEffect(() => {
    const current = document.cookie.split("; ").find((c) => c.startsWith(`${LOCALE_COOKIE}=`))?.split("=")[1];
    if (current !== locale) document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  }, [locale]);
  return children;
}
