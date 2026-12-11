import { tr } from "@/lib/i18n";
/**
 * Emoji drawn with Fluent 3D images from public/emoji/ (see scripts/copy-fluent-emoji.mjs), so they look
 * the same on Windows, Android and iOS. An emoji without an image falls back to the system font.
 */

/** The image name: lowercase codepoints joined by "-", without the FE0F variation selector. */
export function emojiKey(emoji: string): string {
  const out: string[] = [];
  for (const ch of emoji) {
    const cp = ch.codePointAt(0)!;
    if (cp !== 0xfe0f) out.push(cp.toString(16));
  }
  return out.join("-");
}

export const emojiSrc = (emoji: string) => `/emoji/3d/${emojiKey(emoji)}.webp`;

/** True for a string that is one emoji (with its modifiers and joiners), not text. */
export function isSingleEmoji(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 16) return false;
  const segments = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(v)];
  return segments.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]️?⃣/u.test(v);
}

/** One picker entry: the emoji, its English name, its group and search words. */
export type EmojiEntry = { u: string; n: string; g: number; t: string };

export const EMOJI_GROUPS: { id: number; label: string; icon: string }[] = [
  { id: 0, get label() { return tr("emoji.groupSmileys"); }, icon: "😊" },
  { id: 1, get label() { return tr("emoji.groupPeople"); }, icon: "👋" },
  { id: 3, get label() { return tr("emoji.groupAnimals"); }, icon: "🌿" },
  { id: 4, get label() { return tr("language.categories.food"); }, icon: "🍜" },
  { id: 5, get label() { return tr("emoji.groupTravel"); }, icon: "✈️" },
  { id: 6, get label() { return tr("enums.expenseCategory.activities"); }, icon: "⚽" },
  { id: 7, get label() { return tr("emoji.groupObjects"); }, icon: "💡" },
  { id: 8, get label() { return tr("emoji.groupSymbols"); }, icon: "❤️" },
  { id: 9, get label() { return tr("emoji.groupFlags"); }, icon: "🏁" },
];

let index: Promise<EmojiEntry[]> | null = null;
/** The picker's list, fetched once per page and only when it's needed. */
export function loadEmojiIndex(): Promise<EmojiEntry[]> {
  index ??= fetch("/emoji/index.json")
    .then((r) => (r.ok ? (r.json() as Promise<EmojiEntry[]>) : []))
    .catch(() => {
      index = null;
      return [];
    });
  return index;
}

/** Entries whose name or search words contain every word typed. */
export function searchEmoji(list: EmojiEntry[], query: string): EmojiEntry[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((e) => {
    const hay = `${e.n} ${e.t}`;
    return words.every((w) => hay.includes(w));
  });
}

const RECENT_KEY = "atlas.recent-emoji";
const RECENT_EVENT = "atlas:recent-emoji";

/** The stored list as text: a stable snapshot for useSyncExternalStore. "[]" on the server. */
export const recentEmojiSnapshot = () => {
  try {
    return localStorage.getItem(RECENT_KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
export function subscribeRecentEmoji(onChange: () => void) {
  window.addEventListener(RECENT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(RECENT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
export function parseRecentEmoji(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 16) : [];
  } catch {
    return [];
  }
}
/** Emoji I picked myself, newest first. */
export const recentEmoji = () => parseRecentEmoji(recentEmojiSnapshot());
export function rememberEmoji(emoji: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...recentEmoji().filter((e) => e !== emoji)].slice(0, 16)));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch {
    // Private mode: nothing to remember.
  }
}
