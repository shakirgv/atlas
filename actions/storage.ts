"use server";
import { requireUser } from "@/lib/auth";
import { removeFiles, unusedPhotoPaths } from "@/lib/storage";
import { logActivity } from "@/lib/server/activity";
import { fail, isMissingSchema, MIGRATION_028, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type StorageKind = "photos" | "receipts" | "documents" | "covers" | "other";
export type StorageReport = {
  total: number;
  byKind: { kind: StorageKind; bytes: number; files: number }[];
  largest: { name: string; kind: StorageKind; bytes: number; label: string }[];
  byTrip: { tripId: string | null; title: string; bytes: number; files: number }[];
  /** Photos whose 1024 px copy could stand in for the original, and the bytes that would free. */
  originals: { count: number; bytes: number };
};

/** Totals, the 10 largest files and usage per trip, from storage itself. Only my own folder is read. */
export async function storageReport(): Promise<ActionResult<StorageReport>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.rpc("atlas_storage_files");
    if (res.error) throw isMissingSchema(res.error) ? new Error(MIGRATION_028()) : new Error(res.error.message);
    const files = res.data ?? [];

    const [photos, docs, trips, memories, expenses] = await Promise.all([
      supabase.from("photos").select("path, thumb_path, medium_path, entity_type, entity_id, caption").then(must),
      supabase.from("documents").select("file_path, title, trip_id").then(must),
      supabase.from("trips").select("id, title").then(must),
      supabase.from("memories").select("id, trip_id, title").then(must),
      supabase.from("expenses").select("id, trip_id, title").then(must),
    ]);
    const tripTitle = new Map(trips.map((t) => [t.id, t.title]));
    const memTrip = new Map(memories.map((m) => [m.id, m.trip_id]));
    const expTrip = new Map(expenses.map((x) => [x.id, x.trip_id]));
    // Path → kind, trip and a readable label.
    const info = new Map<string, { kind: StorageKind; trip: string | null; label: string }>();
    for (const p of photos) {
      const kind: StorageKind = p.entity_type === "expense" ? "receipts" : "photos";
      const trip = p.entity_type === "memory" ? (memTrip.get(p.entity_id) ?? null) : p.entity_type === "expense" ? (expTrip.get(p.entity_id) ?? null) : p.entity_type === "trip" ? p.entity_id : null;
      const label = p.caption || (p.entity_type === "expense" ? "Receipt" : p.entity_type === "memory" ? "Memory photo" : "Photo");
      for (const path of [p.path, p.thumb_path, (p as { medium_path?: string | null }).medium_path]) if (path) info.set(path, { kind, trip, label });
    }
    for (const d of docs) if (d.file_path) info.set(d.file_path, { kind: "documents", trip: d.trip_id, label: d.title });

    const kinds = new Map<StorageKind, { bytes: number; files: number }>();
    const perTrip = new Map<string | null, { bytes: number; files: number }>();
    const listed: StorageReport["largest"] = [];
    let total = 0;
    for (const f of files) {
      const size = Number(f.size) || 0;
      total += size;
      const i = info.get(f.name);
      const kind: StorageKind = i?.kind ?? (f.bucket === "documents" ? "documents" : /cover/i.test(f.name) ? "covers" : "other");
      const k = kinds.get(kind) ?? { bytes: 0, files: 0 };
      k.bytes += size;
      k.files++;
      kinds.set(kind, k);
      const t = perTrip.get(i?.trip ?? null) ?? { bytes: 0, files: 0 };
      t.bytes += size;
      t.files++;
      perTrip.set(i?.trip ?? null, t);
      listed.push({ name: f.name, kind, bytes: size, label: i?.label ?? f.name.split("/").pop() ?? f.name });
    }

    const sizeOf = new Map(files.map((f) => [f.name, Number(f.size) || 0]));
    const replaceable = photos.filter((p) => {
      const m = (p as { medium_path?: string | null }).medium_path;
      return m && m !== p.path;
    });
    return ok({
      total,
      byKind: (["photos", "receipts", "documents", "covers", "other"] as const).map((kind) => ({ kind, ...(kinds.get(kind) ?? { bytes: 0, files: 0 }) })).filter((k) => k.files),
      largest: listed.sort((a, b) => b.bytes - a.bytes).slice(0, 10),
      byTrip: [...perTrip.entries()].map(([tripId, v]) => ({ tripId, title: tripId ? (tripTitle.get(tripId) ?? "Deleted trip") : "Not tied to a trip", ...v })).sort((a, b) => b.bytes - a.bytes),
      originals: { count: replaceable.length, bytes: replaceable.reduce((n, p) => n + (sizeOf.get(p.path) ?? 0), 0) },
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Clean up originals": a photo that has a 1024 px copy keeps only that copy; the full-size original is
 * deleted. Documents are never touched, and neither is a file still used as a cover or by another photo.
 */
export async function cleanUpOriginals(): Promise<ActionResult<{ count: number }>> {
  try {
    const { supabase, user } = await requireUser();
    const rows = must(await supabase.from("photos").select("id, path, medium_path").not("medium_path", "is", null));
    const list = rows.filter((p) => p.medium_path && p.medium_path !== p.path);
    if (!list.length) return ok({ count: 0 });
    const covers = new Set<string>();
    for (const table of ["trips", "trip_countries", "cities", "places"] as const) {
      const { data } = await supabase.from(table).select("cover_path").not("cover_path", "is", null);
      for (const r of (data ?? []) as { cover_path: string | null }[]) if (r.cover_path) covers.add(r.cover_path);
    }
    let count = 0;
    const freed: string[] = [];
    for (const p of list) {
      if (covers.has(p.path)) continue;
      const { error } = await supabase.from("photos").update({ path: p.medium_path! }).eq("id", p.id);
      if (error) continue;
      freed.push(p.path);
      count++;
    }
    await removeFiles(supabase, "photos", await unusedPhotoPaths(supabase, freed));
    await logActivity(supabase, user.id, { category: "cleanup", action: "originals", detail: `${count} original photos replaced by their 1024 px copies` });
    refreshAll();
    return ok({ count });
  } catch (e) {
    return fail(e);
  }
}
