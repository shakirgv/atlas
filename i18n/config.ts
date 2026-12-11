/**
 * The one list of interface languages. Adding a locale is one line in LOCALES (plus its native name and
 * a messages/<locale>.json created by `npm run i18n:sync`). Pure: proxy, server, browser and scripts.
 */
export const LOCALES = ["en", "az", "ru", "tr"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Development only: accented, ~40% longer English, to spot hard-coded text and layout breaks. */
export const PSEUDO_LOCALE = "en-XA" as const;
export type AppLocale = Locale | typeof PSEUDO_LOCALE;

/** The cookie that remembers the language on this device (also read by next-intl). */
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language in its own name, so anyone can find theirs. Proper names: not in the message files. */
export const NATIVE_NAMES: Record<AppLocale, string> = {
  en: "English",
  az: "Azərbaycanca",
  ru: "Русский",
  tr: "Türkçe",
  "en-XA": "[Ƥšéûðö Éñĝļîšĥ]",
};

/**
 * Set by the proxy on public share and emergency pages: they render in the viewer's language
 * (cookie → Accept-Language), never in the owner's saved one.
 */
export const VIEWER_LOCALE_HEADER = "x-atlas-viewer-locale";
/** next-intl's own request header for a locale taken from the URL (the marketing segment only). */
export const SEGMENT_LOCALE_HEADER = "X-NEXT-INTL-LOCALE";

export const isDev = process.env.NODE_ENV === "development";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** A supported locale, or the pseudo-locale in development. */
export function isAppLocale(value: unknown): value is AppLocale {
  return isLocale(value) || (isDev && value === PSEUDO_LOCALE);
}

/** The languages a switcher offers: the pseudo-locale only in development. */
export function selectableLocales(): AppLocale[] {
  return isDev ? [...LOCALES, PSEUDO_LOCALE] : [...LOCALES];
}

/** The best supported locale for an Accept-Language header ("ru-RU,ru;q=0.9,en;q=0.8" → "ru"), or null. */
export function matchAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)?.[1]).find(Boolean);
      return { tag: (tag ?? "").trim().toLowerCase(), q: q ? Number(q) : 1, i };
    })
    .filter((x) => x.tag && x.tag !== "*" && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { tag } of ranked) {
    const base = tag.split("-")[0];
    if (isLocale(base)) return base;
  }
  return null;
}

/** Intl and date-fns need a real BCP 47 tag; the pseudo-locale formats like English. */
export function intlLocale(locale: string): string {
  return locale === PSEUDO_LOCALE ? "en" : locale;
}

/** The marketing segment: /en, /az/pricing… The locale, or null for any other path. */
export function marketingLocale(pathname: string): Locale | null {
  const first = pathname.split("/")[1] ?? "";
  return isLocale(first) ? first : null;
}
