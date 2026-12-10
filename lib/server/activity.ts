import "server-only";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import type { ServerSupabase } from "@/lib/supabase/server";

export type ActivityCategory = "sign_in" | "security" | "share" | "data" | "cleanup" | "sample";

/**
 * Adds one line to Settings → Activity: an action and a short label, never content or an IP address.
 * Best effort: before 028_settings.sql runs, or if anything fails, nothing is logged and nothing breaks.
 * Sign-in steps run before two-factor is complete, so they write through the server's own client.
 */
export async function logActivity(supabase: ServerSupabase | null, userId: string, e: { category: ActivityCategory; action: string; detail?: string | null; newDevice?: boolean }) {
  const row = { user_id: userId, category: e.category, action: e.action.slice(0, 60), detail: e.detail?.slice(0, 200) ?? null, new_device: Boolean(e.newDevice) };
  try {
    const db = isSharingEnabled() ? createAdminClient() : supabase;
    if (!db) return;
    await db.from("activity_events").insert(row);
  } catch {
    // Logging never stops the action it describes.
  }
}
