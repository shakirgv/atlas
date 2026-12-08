import { modelInfo, WEB_SEARCH_PRICE_USD } from "@/lib/ai/models";

export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  web_searches?: number;
};

/** Cost in USD of one call. Unknown models throw: a guessed price would hide spend. */
export function computeCost(model: string, u: TokenUsage): number {
  const info = modelInfo(model);
  if (!info) throw new Error(`No price configured for model ${model}`);
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const promptTokens = u.input_tokens + read + write;
  const lc = info.price.longContext;
  const p = lc && promptTokens > lc.overTokens ? lc : info.price;
  const tokens = (u.input_tokens * p.input + write * p.cacheWrite + read * p.cacheRead + u.output_tokens * p.output) / 1_000_000;
  return tokens + (u.web_searches ?? 0) * WEB_SEARCH_PRICE_USD;
}
