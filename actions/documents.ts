"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { documentSchema, type DocumentInput } from "@/lib/validation";
import { removeFiles, signDocumentPath } from "@/lib/storage";
import { assertDocumentOpen } from "@/lib/vault";
import { logDocumentEvent } from "@/lib/server/document-events";
import { SENSITIVE_TYPES } from "@/lib/vault-mask";
import type { ServerSupabase } from "@/lib/supabase/server";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { fail, isMissingSchema, MIGRATION_027, must, ok, refreshAll } from "@/actions/_util";
import type { Json } from "@/lib/database.types";
import { migration030 } from "@/lib/document-details";
import type { ActionResult } from "@/lib/types";

/** Reads the real flag from the database, so a caller can't talk its way past the vault. */
async function assertOpen(supabase: ServerSupabase, id: string) {
  await assertDocumentOpen(must(await supabase.from("documents").select("sensitive").eq("id", id).single()));
}

/**
 * documents.details for an insurance document: insurer and hotline, kept with any other keys already there.
 * Left out entirely when there is nothing to save, so saving works before migration 030 too.
 */
function insuranceColumns(type: string, d: { insurer?: string | null; hotline?: string | null }, current: unknown): { details?: Json } {
  const prev = current && typeof current === "object" ? (current as Record<string, unknown>) : {};
  if (type !== "insurance") return {};
  const next = { ...prev, insurer: d.insurer ?? null, hotline: d.hotline ?? null };
  if (!next.insurer && !next.hotline && !prev.insurer && !prev.hotline) return {};
  return { details: next as Json };
}

export async function createDocument(input: DocumentInput): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const { insurer, hotline, ...data } = documentSchema.parse(input);
    const extra = insuranceColumns(data.type, { insurer, hotline }, null);
    const res = await supabase.from("documents").insert({ ...data, ...extra, sensitive: data.sensitive ?? SENSITIVE_TYPES.includes(data.type) }).select("id").single();
    if (extra.details && isMissingSchema(res.error)) throw new Error(migration030());
    const row = must(res);
    await logDocumentEvent(supabase, { documentId: row.id, title: data.title, action: "uploaded" });
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}

export async function updateDocument(id: string, input: DocumentInput): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { insurer, hotline, ...data } = documentSchema.parse(input);
    const did = z.uuid().parse(id);
    await assertOpen(supabase, did);
    const before = await supabase.from("documents").select("*").eq("id", did).single();
    const extra = insuranceColumns(data.type, { insurer, hotline }, (before.data as { details?: unknown } | null)?.details);
    const res = await supabase.from("documents").update({ ...data, ...extra }).eq("id", did);
    if (extra.details && isMissingSchema(res.error)) throw new Error(migration030());
    must(res);
    await logDocumentEvent(supabase, { documentId: did, title: data.title, action: "edited" });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Record the uploaded file (uploaded by the browser straight to the private bucket). */
export async function attachDocumentFile(
  id: string,
  file: { path: string; name: string; mime: string; size: number; pages?: number | null },
): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const did = z.uuid().parse(id);
    await assertOpen(supabase, did);
    const f = z
      .object({ path: z.string().min(10).max(400), name: z.string().max(255), mime: z.string().max(120), size: z.number().int().max(MAX_UPLOAD_BYTES), pages: z.number().int().min(1).max(10000).nullish() })
      .parse(file);
    if (!f.path.startsWith(`${user.id}/document/${did}/`)) throw new Error(tr("errors.invalidUploadPath"));
    const prev = must(await supabase.from("documents").select("file_path, title").eq("id", did).single());
    const fields = { file_path: f.path, file_name: f.name, mime_type: f.mime, size_bytes: f.size };
    // The page count needs migration 027; without it the file is still attached.
    const res = await supabase.from("documents").update({ ...fields, page_count: f.pages ?? null }).eq("id", did);
    if (isMissingSchema(res.error)) must(await supabase.from("documents").update(fields).eq("id", did));
    else must(res);
    if (prev.file_path && prev.file_path !== f.path) await removeFiles(supabase, "documents", [prev.file_path]);
    // A new document's first file is part of its "uploaded" line.
    if (prev.file_path) await logDocumentEvent(supabase, { documentId: did, title: prev.title, action: "edited", detail: "New file" });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Short-lived (5 min) signed URL for preview or download. */
export async function getDocumentUrl(id: string, download = false): Promise<ActionResult<{ url: string; mime: string | null; name: string | null }>> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    const doc = must(await supabase.from("documents").select("file_path, file_name, mime_type, sensitive, title").eq("id", did).single());
    // Before anything is signed: this is the check the vault depends on.
    await assertDocumentOpen(doc);
    if (!doc.file_path) throw new Error(tr("errors.documentNoFile"));
    const url = await signDocumentPath(supabase, doc.file_path, download ? (doc.file_name ?? "document") : undefined);
    if (!url) throw new Error(tr("errors.fileOpenFailed"));
    await logDocumentEvent(supabase, { documentId: did, title: doc.title, action: download ? "downloaded" : "viewed" });
    return ok({ url, mime: doc.mime_type, name: doc.file_name });
  } catch (e) {
    return fail(e);
  }
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const did = z.uuid().parse(id);
    const doc = must(await supabase.from("documents").select("file_path, sensitive, title").eq("id", did).single());
    await assertDocumentOpen(doc);
    must(await supabase.from("documents").delete().eq("id", did));
    await logDocumentEvent(supabase, { documentId: null, title: doc.title, action: "deleted" });
    await removeFiles(supabase, "documents", [doc.file_path]);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Replace with new version": the new document (already saved, with its file) takes the old one's place.
 * The old one is archived and points at the new one; bookings and entry requirements linked to it move over.
 * Trip and country links were copied into the new one when it was created, so its required slots follow too.
 */
export async function replaceDocument(oldId: string, newId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const from = z.uuid().parse(oldId);
    const to = z.uuid().parse(newId);
    if (from === to) throw new Error(tr("errors.server.documents.aDocumentCanTReplace"));
    const old = must(await supabase.from("documents").select("*").eq("id", from).single());
    const next = must(await supabase.from("documents").select("*").eq("id", to).single());
    // Both must be open: replacing is a change to the old one, and the new one may be sensitive too.
    await assertDocumentOpen(old);
    await assertDocumentOpen(next);
    if (!("archived_at" in old)) throw new Error(MIGRATION_027());
    if (old.archived_at) throw new Error(tr("errors.server.documents.thisVersionWasAlreadyReplaced"));
    if (next.archived_at) throw new Error(tr("errors.server.documents.theNewVersionIsArchived"));
    must(await supabase.from("documents").update({ archived_at: new Date().toISOString(), replaced_by: to }).eq("id", from));
    must(await supabase.from("bookings").update({ document_id: to }).eq("document_id", from));
    must(await supabase.from("entry_requirements").update({ document_id: to }).eq("document_id", from));
    // Attachments (migration 022): several documents per booking. Absent before it, which is fine.
    const links = await supabase.from("booking_documents").select("booking_id").eq("document_id", from);
    if (links.data?.length) {
      must(await supabase.from("booking_documents").upsert(links.data.map((l) => ({ booking_id: l.booking_id, document_id: to })), { onConflict: "booking_id,document_id", ignoreDuplicates: true }));
      must(await supabase.from("booking_documents").delete().eq("document_id", from));
    } else if (links.error && !isMissingSchema(links.error)) throw new Error(links.error.message);
    await logDocumentEvent(supabase, { documentId: from, title: old.title, action: "replaced", detail: `By ${next.title}` });
    await logDocumentEvent(supabase, { documentId: to, title: next.title, action: "uploaded", detail: `New version of ${old.title}` });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
