import { tr } from "@/lib/i18n";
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
  assistant: { get label() { return tr("pageTitles.assistant"); }, get hint() { return tr("lib.aiModels.atlasAiChatItsPage"); }, default: true },
  booking_parse: { get label() { return tr("lib.aiModels.bookingParse"); }, get hint() { return tr("lib.aiModels.fillBookingFromPastedConfirmation"); }, default: true },
  receipt_scan: { get label() { return tr("lib.aiModels.receiptScan"); }, get hint() { return tr("lib.aiModels.readExpenseFromReceiptPhoto"); }, default: true },
  inspiration: { get label() { return tr("lib.aiModels.inspirationExtraction"); }, get hint() { return tr("lib.aiModels.turnLinksListsIntoPlaces"); }, default: true },
  suggestions: { get label() { return tr("lib.aiModels.smartSuggestions"); }, get hint() { return tr("lib.aiModels.proactiveIdeasPages"); }, default: true },
  language: { get label() { return tr("settings.language.ai"); }, hint: "Translate & add, starter packs and conversation practice on the Language page.", default: true },
  web_search: { get label() { return tr("lib.aiModels.webSearch"); }, get hint() { return tr("lib.aiModels.letsAssistantSearchWebCurrent"); }, default: false },
};

export const RETENTION_OPTIONS = [
  { value: "forever", get label() { return tr("lib.aiModels.keepForever"); } },
  { value: "90", get label() { return tr("lib.aiModels.n90Days"); } },
  { value: "30", get label() { return tr("lib.aiModels.n30Days"); } },
] as const;
export type Retention = (typeof RETENTION_OPTIONS)[number]["value"];
