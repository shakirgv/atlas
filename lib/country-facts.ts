/**
 * "Good to know" facts per country, for the dashboard. To add a country, add one entry under its
 * ISO code: every field is optional, and a missing one is simply not shown.
 *
 * Plugs, voltage and emergency numbers left out here fall back to data/country-extras.json, and what I
 * edit on a country's Essentials tab wins over both. Check these before relying on them.
 */

export type Phrase = {
  /** What it means. */
  english: string;
  /** How it is written there. */
  local: string;
  /** How to say it, in Latin letters. */
  say?: string;
};

export type CountryFacts = {
  /** ISO 4217. Falls back to the country's main currency. */
  currency?: string;
  plugs?: string[];
  voltage?: string;
  language?: string;
  phrases?: Phrase[];
  emergency?: { general?: string; police?: string; ambulance?: string; fire?: string };
};

export const COUNTRY_FACTS: Record<string, CountryFacts> = {
  KZ: {
    currency: "KZT",
    plugs: ["C", "F"],
    voltage: "220 V",
    language: "Kazakh and Russian",
    phrases: [
      { english: "Hello", local: "Сәлеметсіз бе", say: "sa-le-met-siz be" },
      { english: "Thank you", local: "Рақмет", say: "rakh-met" },
      { english: "How much?", local: "Қанша тұрады?", say: "kan-sha tu-ra-dy" },
      { english: "Help!", local: "Көмектесіңіз!", say: "ko-mek-te-si-niz" },
    ],
    emergency: { general: "112", police: "102", ambulance: "103", fire: "101" },
  },
  RU: {
    currency: "RUB",
    plugs: ["C", "F"],
    voltage: "220 V",
    language: "Russian",
    phrases: [
      { english: "Hello", local: "Здравствуйте", say: "zdrast-vuy-tye" },
      { english: "Thank you", local: "Спасибо", say: "spa-si-ba" },
      { english: "How much?", local: "Сколько стоит?", say: "skol-ka sto-it" },
      { english: "Help!", local: "Помогите!", say: "pa-ma-gi-tye" },
    ],
    emergency: { general: "112", police: "102", ambulance: "103", fire: "101" },
  },
};

export function countryFacts(code: string | null | undefined): CountryFacts {
  return COUNTRY_FACTS[(code ?? "").trim().toUpperCase()] ?? {};
}
