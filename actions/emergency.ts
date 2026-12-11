"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/server/activity";
import { assertDocumentOpen } from "@/lib/vault";
import { isSharingEnabled } from "@/lib/supabase/admin";
import { logDocumentEvent } from "@/lib/server/document-events";
import { EMERGENCY_EXPIRY_HOURS, EMERGENCY_MAX_DOCS, hashEmergencyCode, newEmergencySecrets } from "@/lib/server/emergency";
import { canWatermarkOnServer } from "@/lib/watermark-text";
import { fail, isMissingSchema, MIGRATION_027, must, mustMaybe, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type EmergencyLinkView = {
  id: string;
  label: string | null;
  documentIds: string[];
  expiresAt: string;
  revokedAt: string | null;
  accessCount: number;
  lastAccessAt: string | null;
  createdAt: string;
};

const createSchema = z.object({
  documentIds: z.array(z.uuid()).min(1, { error: () => tr("errors.server.emergency.pickAtLeastOneDocument") }).max(EMERGENCY_MAX_DOCS),
  hours: z.number().refine((h) => (EMERGENCY_EXPIRY_HOURS as readonly number[]).includes(h), { error: () => tr("errors.server.emergency.pick24Hours3Days") }),
  label: z.string().trim().max(80).optional(),
});

/**
 * Makes a link. The token and the code are returned once, here, and only their hashes are kept.
 * Every chosen document must be open (PIN) now, and have a PDF, JPEG or PNG file the server can watermark.
 */
export async function createEmergencyLink(input: z.input<typeof createSchema>): Promise<ActionResult<{ token: string; code: string; expiresAt: string }>> {
  try {
    const { supabase, user } = await requireUser();
    if (!isSharingEnabled()) throw new Error(tr("errors.server.emergency.emergencyLinksNeedSharingTo"));
    const d = createSchema.parse(input);
    const ids = [...new Set(d.documentIds)];
    const docs = must(await supabase.from("documents").select("id, title, sensitive, file_path, mime_type").in("id", ids));
    if (docs.length !== ids.length) throw new Error(tr("errors.server.emergency.aChosenDocumentNoLonger"));
    for (const doc of docs) {
      await assertDocumentOpen(doc);
      if (!doc.file_path) throw new Error(tr("errors.server.emergency.hasNoFile", { title: doc.title }));
      if (!canWatermarkOnServer(doc.mime_type)) throw new Error(tr("errors.server.emergency.isNotAPdfJpeg", { title: doc.title }));
    }
    const s = newEmergencySecrets();
    const expiresAt = new Date(Date.now() + d.hours * 3_600_000).toISOString();
    const res = await supabase.from("emergency_links").insert({
      token_hash: s.tokenHash,
      code_hash: await hashEmergencyCode(s.code, s.salt),
      code_salt: s.salt,
      document_ids: ids,
      label: d.label || null,
      expires_at: expiresAt,
    });
    if (isMissingSchema(res.error)) throw new Error(MIGRATION_027());
    must(res);
    for (const doc of docs) await logDocumentEvent(supabase, { documentId: doc.id, title: doc.title, action: "emergency_created", detail: d.label ? `${d.label}, ${d.hours} h` : `${d.hours} h` });
    await logActivity(supabase, user.id, { category: "share", action: "Created an emergency link", detail: `${docs.length} ${docs.length === 1 ? "document" : "documents"}, ${d.hours} h` });
    refreshAll();
    return ok({ token: s.token, code: s.code, expiresAt });
  } catch (e) {
    return fail(e);
  }
}

export async function listEmergencyLinks(): Promise<ActionResult<{ links: EmergencyLinkView[]; missing: boolean }>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.from("emergency_links").select("id, label, document_ids, expires_at, revoked_at, access_count, last_access_at, created_at").order("created_at", { ascending: false }).limit(50);
    if (isMissingSchema(res.error)) return ok({ links: [], missing: true });
    return ok({
      links: must(res).map((l) => ({ id: l.id, label: l.label, documentIds: l.document_ids, expiresAt: l.expires_at, revokedAt: l.revoked_at, accessCount: l.access_count, lastAccessAt: l.last_access_at, createdAt: l.created_at })),
      missing: false,
    });
  } catch (e) {
    return fail(e);
  }
}

/** Stops the link at once, including a visitor who already entered the code. */
export async function revokeEmergencyLink(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const lid = z.uuid().parse(id);
    const link = mustMaybe(await supabase.from("emergency_links").update({ revoked_at: new Date().toISOString(), session_hash: null, session_until: null }).eq("id", lid).is("revoked_at", null).select("document_ids").maybeSingle());
    if (link) {
      const docs = (await supabase.from("documents").select("id, title").in("id", link.document_ids)).data ?? [];
      for (const doc of docs) await logDocumentEvent(supabase, { documentId: doc.id, title: doc.title, action: "emergency_revoked" });
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
