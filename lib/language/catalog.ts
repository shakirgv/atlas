import { tr } from "@/lib/i18n";
import { getCountry } from "@/lib/countries";

/** Languages Atlas knows by name. `speech` is the BCP-47 tag for speech synthesis and recognition. */
export type LanguageMeta = { code: string; name: string; script: string; speech: string; aliases?: string[] };

export const LANGUAGE_CATALOG: LanguageMeta[] = [
  { code: "ru", name: "Russian", script: "Cyrillic", speech: "ru-RU" },
  { code: "kk", name: "Kazakh", script: "Cyrillic", speech: "kk-KZ" },
  { code: "az", name: "Azerbaijani", script: "Latin", speech: "az-AZ" },
  { code: "tr", name: "Turkish", script: "Latin", speech: "tr-TR" },
  { code: "ka", name: "Georgian", script: "Georgian", speech: "ka-GE" },
  { code: "hy", name: "Armenian", script: "Armenian", speech: "hy-AM" },
  { code: "uk", name: "Ukrainian", script: "Cyrillic", speech: "uk-UA" },
  { code: "be", name: "Belarusian", script: "Cyrillic", speech: "be-BY" },
  { code: "uz", name: "Uzbek", script: "Latin", speech: "uz-UZ" },
  { code: "ky", name: "Kyrgyz", script: "Cyrillic", speech: "ky-KG", aliases: ["Kirghiz"] },
  { code: "tg", name: "Tajik", script: "Cyrillic", speech: "tg-TJ" },
  { code: "mn", name: "Mongolian", script: "Cyrillic", speech: "mn-MN" },
  { code: "sr", name: "Serbian", script: "Cyrillic", speech: "sr-RS" },
  { code: "bg", name: "Bulgarian", script: "Cyrillic", speech: "bg-BG" },
  { code: "mk", name: "Macedonian", script: "Cyrillic", speech: "mk-MK" },
  { code: "en", get name() { return tr("language.editor.english"); }, script: "Latin", speech: "en-GB" },
  { code: "it", name: "Italian", script: "Latin", speech: "it-IT" },
  { code: "fr", name: "French", script: "Latin", speech: "fr-FR" },
  { code: "de", name: "German", script: "Latin", speech: "de-DE" },
  { code: "es", name: "Spanish", script: "Latin", speech: "es-ES" },
  { code: "pt", name: "Portuguese", script: "Latin", speech: "pt-PT" },
  { code: "nl", name: "Dutch", script: "Latin", speech: "nl-NL" },
  { code: "pl", name: "Polish", script: "Latin", speech: "pl-PL" },
  { code: "cs", name: "Czech", script: "Latin", speech: "cs-CZ" },
  { code: "hu", name: "Hungarian", script: "Latin", speech: "hu-HU" },
  { code: "ro", name: "Romanian", script: "Latin", speech: "ro-RO" },
  { code: "hr", name: "Croatian", script: "Latin", speech: "hr-HR" },
  { code: "el", name: "Greek", script: "Greek", speech: "el-GR" },
  { code: "sv", name: "Swedish", script: "Latin", speech: "sv-SE" },
  { code: "no", name: "Norwegian", script: "Latin", speech: "nb-NO", aliases: ["Norwegian Bokmål", "Norwegian Nynorsk"] },
  { code: "da", name: "Danish", script: "Latin", speech: "da-DK" },
  { code: "fi", name: "Finnish", script: "Latin", speech: "fi-FI" },
  { code: "ar", name: "Arabic", script: "Arabic", speech: "ar-SA" },
  { code: "fa", name: "Persian", script: "Arabic", speech: "fa-IR" },
  { code: "he", name: "Hebrew", script: "Hebrew", speech: "he-IL" },
  { code: "hi", name: "Hindi", script: "Devanagari", speech: "hi-IN" },
  { code: "th", name: "Thai", script: "Thai", speech: "th-TH" },
  { code: "vi", name: "Vietnamese", script: "Latin", speech: "vi-VN" },
  { code: "id", name: "Indonesian", script: "Latin", speech: "id-ID" },
  { code: "ja", name: "Japanese", script: "Japanese", speech: "ja-JP" },
  { code: "ko", name: "Korean", script: "Hangul", speech: "ko-KR" },
  { code: "zh", name: "Chinese", script: "Han", speech: "zh-CN" },
];

export function languageMeta(code: string): LanguageMeta | undefined {
  return LANGUAGE_CATALOG.find((l) => l.code === code);
}

export function languageName(code: string) {
  return languageMeta(code)?.name ?? code;
}

export function speechTag(code: string) {
  return languageMeta(code)?.speech ?? code;
}

/** Scripts with an alphabet trainer config. */
export const NON_LATIN = (script: string) => script !== "Latin";

/** Language codes for a country, from the country facts (names like "Russian", "Kazakh"). */
export function countryLanguageCodes(cca2: string): string[] {
  const names = getCountry(cca2)?.languages ?? [];
  const out: string[] = [];
  for (const n of names) {
    const m = LANGUAGE_CATALOG.find((l) => l.name === n || l.aliases?.includes(n));
    if (m && !out.includes(m.code)) out.push(m.code);
  }
  return out;
}

/** Countries (cca2) whose facts list this language. */
export function defaultCountriesFor(code: string, allCodes: string[]): string[] {
  return allCodes.filter((c) => countryLanguageCodes(c).includes(code));
}

export const PHRASE_CATEGORIES = [
  "Greetings",
  "Politeness",
  "Directions",
  "Transport",
  "Food & drink",
  "Shopping & money",
  "Numbers",
  "Time & dates",
  "Accommodation",
  "Emergency",
  "Small talk",
  "Custom",
] as const;
export type PhraseCategory = (typeof PHRASE_CATEGORIES)[number];

export const CARD_DIRECTIONS = ["en_local", "local_en", "listening"] as const;
export type CardDirection = (typeof CARD_DIRECTIONS)[number];
export const DIRECTION_LABEL: Record<CardDirection, string> = { en_local: "English → local", local_en: "Local → English", listening: "Listening" };

/** Languages Atlas treats as known: no trip goal. */
export const KNOWN_BY_DEFAULT = ["en", "az", "tr"];

export const SCENARIOS = ["Ordering in a café", "Buying a metro ticket", "Checking into a hotel", "Asking for directions", "At the pharmacy"] as const;
