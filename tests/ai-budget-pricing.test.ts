import { describe, expect, it } from "vitest";
import { computeCost } from "@/lib/ai/pricing";
import { evaluateBudget, periodStarts, projectMonth } from "@/lib/ai/budget";
import { AI_MODELS, DEFAULT_ASSISTANT_MODEL, DEFAULT_EXTRACTION_MODEL } from "@/lib/ai/models";

describe("computeCost", () => {
  it("prices Sonnet 5.5 input, output, cache reads and writes", () => {
    // 1M of each: 2 + 10 + 0.10 + 2.50
    const c = computeCost("claude-sonnet-5-5", { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 });
    expect(c).toBeCloseTo(14.6, 6);
  });
  it("adds web searches at $10 per 1,000", () => {
    expect(computeCost("claude-sonnet-5-5", { input_tokens: 0, output_tokens: 0, web_searches: 3 })).toBeCloseTo(0.03, 6);
  });
  it("uses Haiku 5.5's higher prices above 100K prompt tokens", () => {
    expect(computeCost("claude-haiku-5-5", { input_tokens: 100_000, output_tokens: 1000 })).toBeCloseTo(0.01 + 0.0005, 6);
    expect(computeCost("claude-haiku-5-5", { input_tokens: 100_001, output_tokens: 1000 })).toBeCloseTo(100_001 * 0.5e-6 + 1000 * 2.5e-6, 9);
  });
  it("refuses an unknown model instead of guessing", () => {
    expect(() => computeCost("claude-unknown", { input_tokens: 1, output_tokens: 1 })).toThrow();
  });
  it("has prices for both default models", () => {
    expect(AI_MODELS.map((m) => m.id)).toEqual(expect.arrayContaining([DEFAULT_ASSISTANT_MODEL, DEFAULT_EXTRACTION_MODEL]));
  });
});

describe("evaluateBudget", () => {
  const base = { daySpent: 0, dailyLimit: null };
  it("stays off until a monthly limit is set", () => {
    expect(evaluateBudget({ ...base, monthSpent: 0, monthlyLimit: null }).state).toBe("unset");
  });
  it("is ok under 80%", () => {
    expect(evaluateBudget({ ...base, monthSpent: 7.99, monthlyLimit: 10 }).state).toBe("ok");
  });
  it("warns at 80%", () => {
    expect(evaluateBudget({ ...base, monthSpent: 8, monthlyLimit: 10 }).state).toBe("warn");
  });
  it("blocks at 100%", () => {
    const r = evaluateBudget({ ...base, monthSpent: 10, monthlyLimit: 10 });
    expect(r.state).toBe("blocked");
    expect(r.reason).toMatch(/Monthly AI limit reached/);
  });
  it("blocks on the daily limit", () => {
    expect(evaluateBudget({ monthSpent: 1, monthlyLimit: 10, daySpent: 2, dailyLimit: 2 }).state).toBe("blocked");
  });
});

describe("periods", () => {
  it("resets on the 1st UTC", () => {
    expect(periodStarts(new Date("2026-12-08T23:30:00Z")).month).toBe("2026-12-01T00:00:00.000Z");
  });
  it("projects linearly to the month end", () => {
    expect(projectMonth(10, new Date("2026-04-16T00:00:00Z"))).toBeCloseTo(20, 6);
  });
});
