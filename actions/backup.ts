"use server";
import { requireUser } from "@/lib/auth";
import { BUCKETS } from "@/lib/config";
import { getVaultState } from "@/lib/vault";
import { isDocumentLocked } from "@/lib/vault-mask";
import { logActivity } from "@/lib/server/activity";
import { fail, isMissingSchema, MIGRATION_028, must, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type BackupFile = { zipPath: string; url: string; bytes: number };

/**
 * Short-lived links to every photo, receipt and document file, for the full ZIP backup built in the
 * browser. Documents the PIN keeps locked are left out until you unlock them.
 */
export async function backupFiles(): Promise<ActionResult<{ files: BackupFile[]; lockedSkipped: number }>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.rpc("atlas_storage_files");
    if (res.error) throw isMissingSchema(res.error) ? new Error(MIGRATION_028()) : new Error(res.error.message);
    const vault = await getVaultState();
    const docs = must(await supabase.from("documents").select("file_path, sensitive, type"));
    const locked = new Set(docs.filter((d) => d.file_path && isDocumentLocked(d, vault)).map((d) => d.file_path!));
    const photos = new Set(must(await supabase.from("photos").select("path, entity_type")).filter((p) => p.entity_type === "expense").map((p) => p.path));

    const out: BackupFile[] = [];
    let lockedSkipped = 0;
    for (const bucket of ["photos", "documents"] as const) {
      const list = (res.data ?? []).filter((f) => f.bucket === bucket && !(bucket === "documents" && locked.has(f.name) && ++lockedSkipped));
      for (let i = 0; i < list.length; i += 100) {
        const chunk = list.slice(i, i + 100);
        const { data } = await supabase.storage.from(BUCKETS[bucket]).createSignedUrls(chunk.map((f) => f.name), 600);
        for (const [j, item] of (data ?? []).entries()) {
          if (!item.signedUrl) continue;
          const f = chunk[j];
          const folder = bucket === "documents" ? "documents" : photos.has(f.name) ? "receipts" : "photos";
          // Drop the user-id folder: the ZIP is yours anyway.
          out.push({ zipPath: `${folder}/${f.name.split("/").slice(1).join("/")}`, url: item.signedUrl, bytes: Number(f.size) || 0 });
        }
      }
    }
    return ok({ files: out, lockedSkipped });
  } catch (e) {
    return fail(e);
  }
}

/** Called once the browser has saved the ZIP: resets the backup reminder and adds a line to Activity. */
export async function markBackupDone(detail: { files: number; encrypted: boolean }): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    await supabase.from("settings").update({ last_backup_at: new Date().toISOString() }).eq("user_id", user.id);
    await logActivity(supabase, user.id, { category: "data", action: "Exported a full backup (ZIP)", detail: `${detail.files} files${detail.encrypted ? ", encrypted" : ""}` });
    return ok();
  } catch (e) {
    return fail(e);
  }
}
