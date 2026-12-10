"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { assertDocumentOpen } from "@/lib/vault";
import { logDocumentEvent } from "@/lib/server/document-events";
import { fail, isMissingSchema, must, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type DocumentEvent = { id: string; documentId: string | null; title: string | null; action: string; detail: string | null; at: string };
export type ActivityResult = { events: DocumentEvent[]; missing: boolean };

const RETENTION_MONTHS = 12;
const toEvent = (r: { id: string; document_id: string | null; document_title: string | null; action: string; detail: string | null; created_at: string }): DocumentEvent => ({
  id: r.id,
  documentId: r.document_id,
  title: r.document_title,
  action: r.action,
  detail: r.detail,
  at: r.created_at,
});

/** The viewer's History: under the same PIN rule as the document itself. */
export async function getDocumentHistory(id: string): Promise<ActionResult<ActivityResult>> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    await assertDocumentOpen(must(await supabase.from("documents").select("sensitive").eq("id", did).single()));
    const res = await supabase.from("document_events").select("*").eq("document_id", did).order("created_at", { ascending: false }).limit(50);
    if (isMissingSchema(res.error)) return ok({ events: [], missing: true });
    return ok({ events: must(res).map(toEvent), missing: false });
  } catch (e) {
    return fail(e);
  }
}

/** Settings → Activity: the latest lines across all documents. Lines older than 12 months are removed first. */
export async function getDocumentActivity(): Promise<ActionResult<ActivityResult>> {
  try {
    const { supabase } = await requireUser();
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS);
    const pruned = await supabase.from("document_events").delete().lt("created_at", cutoff.toISOString());
    if (isMissingSchema(pruned.error)) return ok({ events: [], missing: true });
    const res = await supabase.from("document_events").select("*").order("created_at", { ascending: false }).limit(200);
    return ok({ events: must(res).map(toEvent), missing: false });
  } catch (e) {
    return fail(e);
  }
}

/** Things that happen in the browser only (a watermarked copy, an offline copy) are reported here. */
export async function logDocumentAction(id: string, action: "watermarked" | "offline_saved", detail?: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    const kind = z.enum(["watermarked", "offline_saved"]).parse(action);
    const note = z.string().trim().max(120).optional().parse(detail);
    const doc = must(await supabase.from("documents").select("sensitive, title").eq("id", did).single());
    await assertDocumentOpen(doc);
    await logDocumentEvent(supabase, { documentId: did, title: doc.title, action: kind, detail: note || null });
    return ok();
  } catch (e) {
    return fail(e);
  }
}
