import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { AiFeature } from "@/lib/ai/models";
import { hasApiKey, loadAiSettings } from "@/lib/ai/settings";

/**
 * An AI feature is usable: the key is set, AI is set up (a monthly limit) and the feature's toggle in Settings → AI
 * is on. Pages use it to show or hide their AI buttons; the call itself still goes through guardAi.
 */
export async function aiFeatureOn(db: ServerSupabase, feature: AiFeature) {
  if (!hasApiKey()) return false;
  try {
    const s = await loadAiSettings(db);
    return s.features[feature] && s.monthlyLimit !== null;
  } catch {
    return false;
  }
}
