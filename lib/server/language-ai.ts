import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { hasApiKey, loadAiSettings } from "@/lib/ai/settings";

/** Language AI is usable: key set, AI set up (monthly limit), and the Language AI toggle on. */
export async function languageAiOn(db: ServerSupabase) {
  if (!hasApiKey()) return false;
  try {
    const s = await loadAiSettings(db);
    return s.features.language && s.monthlyLimit !== null;
  } catch {
    return false;
  }
}
