import { createTranslator } from "next-intl";
import type en from "@/messages/en.json";
import type { AppLocale } from "@/i18n/config";

/**
 * The translator for code outside React (helpers in lib/ that build labels, toasts, exports). Like the
 * formatting module's locale, it is set once per render: by the request config on the server and by
 * ClientLocale in the browser, before anything below renders. Components use useTranslations / getTranslations.
 * Server-side text for someone else (emails, jobs) uses getTranslatorFor(locale) from i18n/locale instead.
 */
type Messages = typeof en;
const make = (locale: AppLocale, messages: Messages) => createTranslator({ locale, messages });
export type Translator = ReturnType<typeof make>;

let current: Translator | null = null;
let currentLocale: AppLocale = "en";

export function setTranslator(locale: AppLocale, messages: Messages) {
  if (current && currentLocale === locale && lastMessages === messages) return;
  current = make(locale, messages);
  currentLocale = locale;
  lastMessages = messages;
}
let lastMessages: Messages | null = null;

/** A box per server action or API request, filled by bindRequestTranslator (i18n/locale) once the locale is known. */
export type TranslatorBox = { t: Translator | null };
type Store = { getStore(): TranslatorBox | undefined };
const g = globalThis as { __atlasFallbackTr?: Translator; __atlasTrStore?: Store };

/**
 * The translator in effect: this action's or API request's own (so concurrent requests in other languages
 * never mix), else the one the page render set, else the server's English fallback (see instrumentation.ts).
 */
const active = (): Translator | null => g.__atlasTrStore?.getStore()?.t ?? current ?? g.__atlasFallbackTr ?? null;

/** `tr("units.cities", { count: 3 })` → "3 cities". With no translator at all (tests without setup), the key. */
export const tr: Translator = new Proxy((() => "") as unknown as Translator, {
  apply(_target, _this, args: unknown[]) {
    const t = active();
    if (!t) return String(args[0]);
    return (t as unknown as (...a: unknown[]) => string)(...args);
  },
  get(_target, prop) {
    const t = active();
    if (!t) return (key: string) => key;
    const v = (t as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === "function" ? v.bind(t) : v;
  },
});
