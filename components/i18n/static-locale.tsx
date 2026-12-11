"use client";
import { useEffect, useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import { ClientLocale } from "@/components/i18n/client-locale";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, matchAcceptLanguage, type Locale } from "@/i18n/config";
import { loadMessages, type Messages } from "@/i18n/messages";

/** This device's language: the cookie, else the browser's languages, else English. */
function deviceLocale(): Locale {
  const cookie = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${LOCALE_COOKIE}=`))
    ?.split("=")[1];
  if (isLocale(cookie)) return cookie;
  return matchAcceptLanguage(navigator.languages?.join(",") || navigator.language) ?? DEFAULT_LOCALE;
}

/**
 * For pages built once and kept by the service worker (/sos, /offline-documents): the HTML is rendered in
 * English at build time, so the device's language is loaded here, in the browser. Offline, if its messages
 * were never cached, the page stays in English.
 */
export function StaticLocale({ children }: { children: React.ReactNode }) {
  const [loaded, setLoaded] = useState<{ locale: Locale; messages: Messages } | null>(null);
  useEffect(() => {
    const locale = deviceLocale();
    if (locale === DEFAULT_LOCALE) return;
    let live = true;
    loadMessages(locale)
      .then((messages) => {
        if (!live) return;
        document.documentElement.lang = locale;
        setLoaded({ locale, messages });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!loaded) return children;
  return (
    <NextIntlClientProvider locale={loaded.locale} messages={loaded.messages}>
      <ClientLocale locale={loaded.locale}>{children}</ClientLocale>
    </NextIntlClientProvider>
  );
}
