/**
 * The one place for Claude model ids and prices. Safe to import on the client (Settings selects).
 *
 * Prices are USD per million tokens, from the official pricing page
 * (https://platform.claude.com/docs/en/about-claude/pricing), checked 2026-12-08.
 * Cache writes use the 5-minute rate (Atlas only uses the default 5-minute cache).
 */
export type ModelPrice = {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  /** Prices above a prompt-length threshold (Haiku 5.5 bills prompts over 100K tokens higher). */
  longContext?: { overTokens: number; input: number; cacheWrite: number; cacheRead: number; output: number };
};

export type ModelInfo = { id: string; label: string; price: ModelPrice; fallbacks: boolean };

export const AI_MODELS: ModelInfo[] = [
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    price: { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
    fallbacks: true,
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    price: { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
    fallbacks: true,
  },
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    price: {
      input: 0.1,
      cacheWrite: 0.125,
      cacheRead: 0.01,
      output: 0.5,
      longContext: { overTokens: 100_000, input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 },
    },
    // Haiku has no server-side refusal fallback.
    fallbacks: false,
  },
];

/** Web search tool: $10 per 1,000 searches (same page, same date). */
export const WEB_SEARCH_PRICE_USD = 0.01;

export const DEFAULT_ASSISTANT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_EXTRACTION_MODEL = "claude-haiku-5-5";

export function modelInfo(id: string): ModelInfo | undefined {
  return AI_MODELS.find((m) => m.id === id);
}

export const AI_FEATURES = ["assistant", "booking_parse", "receipt_scan", "inspiration", "suggestions", "web_search", "language"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_FEATURE_META: Record<AiFeature, { label: string; hint: string; default: boolean }> = {
  assistant: { label: "Assistant", hint: "Atlas AI chat, on its page and in the side panel.", default: true },
  booking_parse: { label: "Booking parse", hint: "Fill a booking from pasted confirmation text.", default: true },
  receipt_scan: { label: "Receipt scan", hint: "Read an expense from a receipt photo.", default: true },
  inspiration: { label: "Inspiration extraction", hint: "Turn links and lists into places.", default: true },
  suggestions: { label: "Smart suggestions", hint: "Proactive ideas on pages.", default: true },
  language: { label: "Language AI", hint: "Translate & add, starter packs and conversation practice on the Language page.", default: true },
  web_search: { label: "Web search", hint: "Lets the assistant search the web for current info. Adds $10 per 1,000 searches.", default: false },
};

export const RETENTION_OPTIONS = [
  { value: "forever", label: "Keep forever" },
  { value: "90", label: "90 days" },
  { value: "30", label: "30 days" },
] as const;
export type Retention = (typeof RETENTION_OPTIONS)[number]["value"];
