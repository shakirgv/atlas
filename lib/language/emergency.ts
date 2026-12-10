/**
 * Emergency phrases the SOS page starts from when the phrasebook has none of its own for the language.
 * Phrases in my phrasebook's "Emergency" category come first and replace a bundled one with the same English.
 * Pure: server, browser and tests.
 */

export type EmergencyPhrase = { english: string; local: string; translit: string | null };

type Entry = [english: string, local: string, say: string];

/** The English lines in the order the SOS page lists them. */
export const EMERGENCY_ENGLISH = [
  "Help!",
  "It's an emergency",
  "Call an ambulance!",
  "Call the police!",
  "I need a doctor",
  "Where is the hospital?",
  "Where is the pharmacy?",
  "I'm lost",
  "I lost my passport",
  "Where is the embassy?",
  "I'm allergic to …",
  "Please write it down",
] as const;

/** "Please take me to this address", for the taxi card. */
export const TAXI_ENGLISH = "Please take me to this address";

const LISTS: Record<string, { phrases: Entry[]; dontSpeak: Entry; taxi: Entry }> = {
  ru: {
    phrases: [
      ["Help!", "Помогите!", "pa-ma-gee-tye"],
      ["It's an emergency", "Это срочно!", "e-ta sroch-na"],
      ["Call an ambulance!", "Вызовите скорую помощь!", "vy-za-vee-tye sko-ru-yu po-mashch"],
      ["Call the police!", "Вызовите полицию!", "vy-za-vee-tye pa-lee-tsy-yu"],
      ["I need a doctor", "Мне нужен врач", "mnye nu-zhen vrach"],
      ["Where is the hospital?", "Где больница?", "gdye bal-nee-tsa"],
      ["Where is the pharmacy?", "Где аптека?", "gdye ap-tye-ka"],
      ["I'm lost", "Я заблудился (заблудилась)", "ya za-blu-deel-sya (za-blu-dee-las)"],
      ["I lost my passport", "Я потерял (потеряла) паспорт", "ya pa-tye-ryal (pa-tye-rya-la) pas-part"],
      ["Where is the embassy?", "Где посольство?", "gdye pa-sol-stva"],
      ["I'm allergic to …", "У меня аллергия на …", "u mye-nya al-ler-gee-ya na"],
      ["Please write it down", "Напишите, пожалуйста", "na-pee-shy-tye, pa-zhal-sta"],
    ],
    dontSpeak: ["I don't speak Russian", "Я не говорю по-русски", "ya nye ga-va-ryu pa-rus-kee"],
    taxi: [TAXI_ENGLISH, "Отвезите меня, пожалуйста, по этому адресу", "at-vye-zee-tye mye-nya, pa-zhal-sta, pa e-ta-mu a-dre-su"],
  },
};

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const hasBundledEmergency = (lang: string) => Boolean(LISTS[lang]);

/**
 * The SOS list for a language: my own Emergency phrases first (they win over a bundled line with the same
 * English), then the bundled ones, with "I don't speak …" after the first few. At most 15.
 */
export function emergencyPhrases(lang: string, mine: EmergencyPhrase[]): EmergencyPhrase[] {
  const list = LISTS[lang];
  const own = new Set(mine.map((p) => norm(p.english)));
  const bundled = list ? [...list.phrases.slice(0, 8), list.dontSpeak, ...list.phrases.slice(8)].filter(([en]) => !own.has(norm(en))).map(([english, local, translit]) => ({ english, local, translit })) : [];
  return [...mine, ...bundled].slice(0, 15);
}

/** The taxi card's line: mine from the phrasebook when I have it, else the bundled one, else null. */
export function taxiPhrase(lang: string, mine: EmergencyPhrase[]): EmergencyPhrase | null {
  const own = mine.find((p) => norm(p.english) === norm(TAXI_ENGLISH));
  if (own) return own;
  const t = LISTS[lang]?.taxi;
  return t ? { english: t[0], local: t[1], translit: t[2] } : null;
}
