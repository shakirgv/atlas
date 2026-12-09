/**
 * The traveller's essentials every country phrasebook starts from: greetings, getting by and numbers 1–10.
 * They are saved into the shared phrasebook of the language (no per-country copies), and only on request.
 */
import type { PhraseDraft } from "./types";

type Entry = [english: string, local: string, say: string];

/** English lines, in the order the card lists them. Matching is on these, case and punctuation aside. */
export const ESSENTIAL_ENGLISH = [
  "Hello",
  "Thank you",
  "Please",
  "Yes",
  "No",
  "How much is it?",
  "Where is …?",
  "I don't understand",
  "Help!",
  "The bill, please",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
] as const;

const CATEGORY: Record<string, string> = {
  Hello: "Greetings",
  "Thank you": "Politeness",
  Please: "Politeness",
  Yes: "Greetings",
  No: "Greetings",
  "How much is it?": "Shopping & money",
  "Where is …?": "Directions",
  "I don't understand": "Small talk",
  "Help!": "Emergency",
  "The bill, please": "Food & drink",
};

const LISTS: Record<string, Entry[]> = {
  ru: [
    ["Hello", "Здравствуйте", "zdrast-vuy-tye"],
    ["Thank you", "Спасибо", "spa-see-ba"],
    ["Please", "Пожалуйста", "pa-zhal-sta"],
    ["Yes", "Да", "da"],
    ["No", "Нет", "nyet"],
    ["How much is it?", "Сколько стоит?", "skol-ka sto-eet"],
    ["Where is …?", "Где находится …?", "gdye na-kho-deet-sya"],
    ["I don't understand", "Я не понимаю", "ya nye pa-nee-ma-yu"],
    ["Help!", "Помогите!", "pa-ma-gee-tye"],
    ["The bill, please", "Счёт, пожалуйста", "shchyot, pa-zhal-sta"],
    ["One", "Один", "a-deen"],
    ["Two", "Два", "dva"],
    ["Three", "Три", "tree"],
    ["Four", "Четыре", "chye-ty-rye"],
    ["Five", "Пять", "pyat"],
    ["Six", "Шесть", "shest"],
    ["Seven", "Семь", "syem"],
    ["Eight", "Восемь", "vo-syem"],
    ["Nine", "Девять", "dye-vyat"],
    ["Ten", "Десять", "dye-syat"],
  ],
  kk: [
    ["Hello", "Сәлеметсіз бе", "sa-le-met-siz be"],
    ["Thank you", "Рақмет", "rakh-met"],
    ["Please", "Өтінемін", "o-ti-ne-min"],
    ["Yes", "Иә", "i-ya"],
    ["No", "Жоқ", "zhok"],
    ["How much is it?", "Қанша тұрады?", "kan-sha tu-ra-dy"],
    ["Where is …?", "… қайда?", "kai-da"],
    ["I don't understand", "Мен түсінбеймін", "men tu-sin-bey-min"],
    ["Help!", "Көмектесіңіз!", "ko-mek-te-si-niz"],
    ["The bill, please", "Есепшотты беріңізші", "e-sep-shot-ty be-ri-niz-shi"],
    ["One", "Бір", "bir"],
    ["Two", "Екі", "e-ki"],
    ["Three", "Үш", "ush"],
    ["Four", "Төрт", "tort"],
    ["Five", "Бес", "bes"],
    ["Six", "Алты", "al-ty"],
    ["Seven", "Жеті", "zhe-ti"],
    ["Eight", "Сегіз", "se-giz"],
    ["Nine", "Тоғыз", "to-ghyz"],
    ["Ten", "Он", "on"],
  ],
};

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const ESSENTIAL_KEYS = new Set(ESSENTIAL_ENGLISH.map(norm));

/** Whether a phrase is one of the essentials, by its English. */
export function isEssential(english: string) {
  return ESSENTIAL_KEYS.has(norm(english));
}

/** Position on the card: essentials in list order, everything else after. */
export function essentialRank(english: string) {
  const i = ESSENTIAL_ENGLISH.findIndex((e) => norm(e) === norm(english));
  return i < 0 ? ESSENTIAL_ENGLISH.length : i;
}

/** The bundled essentials for a language that has a list. */
export function hasEssentials(lang: string) {
  return Boolean(LISTS[lang]);
}

/** Essentials not in the phrasebook yet, ready for savePhrases. */
export function missingEssentials(lang: string, have: { english: string }[]): PhraseDraft[] {
  const got = new Set(have.map((p) => norm(p.english)));
  return (LISTS[lang] ?? [])
    .filter(([en]) => !got.has(norm(en)))
    .map(([english, local_text, transliteration]) => ({ english, local_text, transliteration, category: CATEGORY[english] ?? "Numbers", notes: null, source: "manual" }));
}
