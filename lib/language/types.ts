import { tr } from "@/lib/i18n";
import type { CardDirection, PhraseCategory } from "./catalog";

export type PhraseSource = "manual" | "ai" | "migrated";

export type Phrase = {
  id: string;
  language: string;
  english: string;
  local_text: string;
  transliteration: string | null;
  category: PhraseCategory | string;
  notes: string | null;
  favorite: boolean;
  source: PhraseSource;
  verified: boolean;
  created_at: string;
};

/** A phrase not saved yet (AI output or a draft). */
export type PhraseDraft = Pick<Phrase, "english" | "local_text" | "transliteration" | "category" | "notes"> & { source: PhraseSource };

export type Card = {
  id: string;
  phrase_id: string;
  language: string;
  direction: CardDirection;
  ease: number;
  interval_days: number;
  reps: number;
  lapses: number;
  due_at: string;
  last_review_at: string | null;
};

export type LanguageSettings = {
  directions: CardDirection[];
  typing: boolean;
  new_per_day: number;
  goal_minutes: number;
  reminder_on: boolean;
  reminder_time: string;
  quiet_start: string | null;
  quiet_end: string | null;
  tts_rate: number;
  show_translit: boolean;
};

export const DEFAULT_LANGUAGE_SETTINGS: LanguageSettings = {
  directions: ["en_local", "local_en"],
  typing: false,
  new_per_day: 10,
  goal_minutes: 5,
  reminder_on: false,
  reminder_time: "20:00",
  quiet_start: null,
  quiet_end: null,
  tts_rate: 1,
  show_translit: true,
};

export type AlphabetProgress = Record<string, { streak: number; mastered: boolean }>;

export type Language = {
  code: string;
  name: string;
  script: string;
  countries: string[];
  voice_uri: string | null;
  directions: CardDirection[] | null;
  typing: boolean | null;
  new_per_day: number | null;
  goal_minutes: number | null;
  known: boolean;
  alphabet_progress: AlphabetProgress;
};

/** A trip that needs this language, for cards and goals. */
export type LanguageTrip = { id: string; title: string; start: string; countries: string[] };

export type LanguageSummary = Language & {
  phraseCount: number;
  /** Phrases with a card that has been answered Good/Easy at least once. */
  learned: number;
  dueToday: number;
  newAvailable: number;
  streak: number;
  minutesToday: number;
  reviewedToday: boolean;
  trips: LanguageTrip[];
  goal: { target: number; departure: string; tripTitle: string; startedOn: string } | null;
};

/** Phrases learned before a trip goal counts as met. */
export const GOAL_PHRASES = 50;

export function sourceLabel(p: Pick<Phrase, "source" | "verified">) {
  if (p.verified) return tr("language.sources.verified");
  if (p.source === "ai") return tr("language.sources.aiUnverified");
  if (p.source === "migrated") return tr("language.sources.migrated");
  return tr("language.sources.manual");
}
