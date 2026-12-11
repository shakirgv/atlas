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

/** `tr("units.cities", { count: 3 })` → "3 cities". Before a translator is set (tests without setup), the key. */
export const tr: Translator = new Proxy((() => "") as unknown as Translator, {
  apply(_target, _this, args: unknown[]) {
    if (!current) return String(args[0]);
    return (current as unknown as (...a: unknown[]) => string)(...args);
  },
  get(_target, prop) {
    if (!current) return (key: string) => key;
    const v = (current as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === "function" ? v.bind(current) : v;
  },
});
