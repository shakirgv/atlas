import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { isMissingSchema } from "@/actions/_util";
import { AI_FEATURE_META, AI_FEATURES, DEFAULT_ASSISTANT_MODEL, DEFAULT_EXTRACTION_MODEL, modelInfo, type AiFeature, type Retention } from "@/lib/ai/models";
import { evaluateBudget, periodStarts, type BudgetCheck } from "@/lib/ai/budget";
import { AI_MESSAGES, AiError } from "@/lib/ai/errors";

export type AiSettings = {
  monthlyLimit: number | null;
  dailyLimit: number | null;
  assistantModel: string;
  extractionModel: string;
  features: Record<AiFeature, boolean>;
  retention: Retention;
};

export function hasApiKey() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export async function loadAiSettings(supabase: ServerSupabase): Promise<AiSettings> {
  const { data, error } = await supabase.from("ai_settings").select("*").maybeSingle();
  if (error) throw isMissingSchema(error) ? new AiError("migration", AI_MESSAGES.migration) : new Error(error.message);
  const raw = (data?.features ?? {}) as Partial<Record<AiFeature, boolean>>;
  const features = Object.fromEntries(AI_FEATURES.map((f) => [f, typeof raw[f] === "boolean" ? raw[f] : AI_FEATURE_META[f].default])) as Record<AiFeature, boolean>;
  const pick = (id: string | null | undefined, fallback: string) => (id && modelInfo(id) ? id : fallback);
  return {
    monthlyLimit: data?.monthly_limit_usd != null ? Number(data.monthly_limit_usd) : null,
    dailyLimit: data?.daily_limit_usd != null ? Number(data.daily_limit_usd) : null,
    assistantModel: pick(data?.assistant_model, DEFAULT_ASSISTANT_MODEL),
    extractionModel: pick(data?.extraction_model, DEFAULT_EXTRACTION_MODEL),
    features,
    retention: (["forever", "90", "30"].includes(data?.retention ?? "") ? data!.retention : "forever") as Retention,
  };
}

export async function spendSince(supabase: ServerSupabase, sinceIso: string) {
  const { data, error } = await supabase.from("ai_usage").select("cost_usd").gte("created_at", sinceIso);
  if (error) throw isMissingSchema(error) ? new AiError("migration", AI_MESSAGES.migration) : new Error(error.message);
  return (data ?? []).reduce((s, r) => s + Number(r.cost_usd), 0);
}

export async function checkBudget(supabase: ServerSupabase, settings: AiSettings): Promise<BudgetCheck> {
  const { month, day } = periodStarts();
  const [monthSpent, daySpent] = await Promise.all([spendSince(supabase, month), settings.dailyLimit ? spendSince(supabase, day) : Promise.resolve(0)]);
  return evaluateBudget({ monthSpent, daySpent, monthlyLimit: settings.monthlyLimit, dailyLimit: settings.dailyLimit });
}

/**
 * Runs before every AI call: key present, schema present, feature on, spend under the limits.
 * Throws an AiError with a message the UI shows as-is.
 */
export async function guardAi(supabase: ServerSupabase, feature: AiFeature | "test") {
  if (!hasApiKey()) throw new AiError("no_key", AI_MESSAGES.no_key);
  const settings = await loadAiSettings(supabase);
  if (feature !== "test" && !settings.features[feature]) throw new AiError("disabled", AI_MESSAGES.disabled);
  const budget = await checkBudget(supabase, settings);
  if (budget.state === "unset") throw new AiError("unset", budget.reason!);
  if (budget.state === "blocked") throw new AiError("limit", budget.reason!);
  return { settings, budget };
}
