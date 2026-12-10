import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";

export const DOCUMENT_EVENT_ACTIONS = [
  "uploaded",
  "edited",
  "replaced",
  "deleted",
  "viewed",
  "downloaded",
  "watermarked",
  "offline_saved",
  "emergency_created",
  "emergency_opened",
  "emergency_revoked",
] as const;
export type DocumentEventAction = (typeof DOCUMENT_EVENT_ACTIONS)[number];

type Client = Pick<ServerSupabase, "from">;

/**
 * One line in a document's activity log. Best effort: a missing table (migration 027 not run) or any
 * other failure never blocks the action itself. Only the action, title and a short note are stored:
 * never file contents, reference numbers or PINs. The error isn't logged either, as it may echo values.
 */
export async function logDocumentEvent(
  supabase: Client,
  e: { documentId: string | null; title: string | null; action: DocumentEventAction; detail?: string | null; userId?: string },
) {
  try {
    await supabase.from("document_events").insert({
      document_id: e.documentId,
      document_title: e.title?.slice(0, 200) ?? null,
      action: e.action,
      detail: e.detail?.slice(0, 200) ?? null,
      // Only the service-role client (emergency links) passes this; with a user session the default applies.
      ...(e.userId ? { user_id: e.userId } : {}),
    });
  } catch {
    // Ignored on purpose; see above.
  }
}
