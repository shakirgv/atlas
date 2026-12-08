import type { AlphabetConfig } from "./types";
import { KAZAKH_CYRILLIC, RUSSIAN_CYRILLIC } from "./cyrillic";

/** Alphabet trainers by language. Add a config file per script and register its languages here. */
const BY_LANGUAGE: Record<string, AlphabetConfig> = {
  ru: RUSSIAN_CYRILLIC,
  kk: KAZAKH_CYRILLIC,
  uk: RUSSIAN_CYRILLIC,
  be: RUSSIAN_CYRILLIC,
  bg: RUSSIAN_CYRILLIC,
  ky: RUSSIAN_CYRILLIC,
};

export function alphabetFor(code: string): AlphabetConfig | null {
  return BY_LANGUAGE[code] ?? null;
}

export const hasAlphabet = (code: string) => Boolean(BY_LANGUAGE[code]);

/** Progress key of a letter row ("Ж ж" → "Ж"). */
export const letterKey = (letter: string) => letter.split(" ")[0]!;

export const MASTERY_STREAK = 3;

/** Answer a letter: the streak grows on a correct answer and resets on a wrong one; 3 in a row = mastered. */
export function answerLetter(p: { streak: number; mastered: boolean } | undefined, correct: boolean) {
  const streak = correct ? (p?.streak ?? 0) + 1 : 0;
  return { streak, mastered: (p?.mastered ?? false) || streak >= MASTERY_STREAK };
}
