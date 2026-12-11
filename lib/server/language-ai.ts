import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { aiFeatureOn } from "@/lib/server/ai-on";

/** Language AI is usable: key set, AI set up (monthly limit), and the Language AI toggle on. */
export async function languageAiOn(db: ServerSupabase) {
  return aiFeatureOn(db, "language");
}
