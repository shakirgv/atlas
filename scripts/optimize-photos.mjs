#!/usr/bin/env node
/**
 * One-off: brings existing uploaded photos up to the current upload pipeline. Each photo is re-encoded as
 * WebP (2560 px long edge, quality 82) with no EXIF or GPS, and gets a 400 px thumbnail and a 1024 px copy.
 * The EXIF date and GPS already stored in the database are kept; only the files lose them.
 *
 * Needs migration 025 (photos.medium_path, photos.optimized_at). Idempotent and resumable: a photo is done
 * once `optimized_at` is set, and every run picks up the ones still without it. Files keep their paths, so
 * covers and links keep working. Receipts and Wikimedia photos are left alone.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/optimize-photos.mjs [--dry-run] [--limit 200]
 */
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limitAt = args.indexOf("--limit");
const limit = limitAt >= 0 ? Number(args[limitAt + 1]) || 0 : 0;

const BUCKET = "photos";
const FULL = 2560;
const MEDIUM = 1024;
const THUMB = 400;
const db = createClient(url, key, { auth: { persistSession: false } });

/** `user/memory/id/uuid.webp` → `user/memory/id/uuid` */
const base = (path) => path.replace(/\.[a-z0-9]+$/i, "");

async function encode(input, side, quality) {
  // sharp drops all metadata unless asked to keep it; rotate() applies the EXIF orientation first.
  return sharp(input).rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
}

async function upload(path, data) {
  const { error } = await db.storage.from(BUCKET).upload(path, data, { contentType: "image/webp", upsert: true });
  if (error) throw new Error(`${path}: ${error.message}`);
}

const done = new Map(); // path → row values, for copies of a trip that share one file
let processed = 0;
let failed = 0;

for (;;) {
  const { data: rows, error } = await db
    .from("photos")
    .select("id, path, thumb_path, medium_path")
    .is("optimized_at", null)
    .eq("source", "upload")
    .neq("entity_type", "expense")
    .order("created_at")
    .limit(50);
  if (error) {
    console.error(error.message.includes("optimized_at") ? "Run supabase/migrations/025_memories.sql first." : error.message);
    process.exit(1);
  }
  const todo = rows.filter((r) => !done.has(`skip:${r.id}`));
  if (!todo.length) break;
  for (const row of todo) {
    if (limit && processed >= limit) break;
    try {
      let values = done.get(row.path);
      if (!values) {
        const { data: blob, error: dl } = await db.storage.from(BUCKET).download(row.path);
        if (dl || !blob) throw new Error(`${row.path}: ${dl?.message ?? "missing file"}`);
        const input = Buffer.from(await blob.arrayBuffer());
        const full = await encode(input, FULL, 82);
        const medium = await encode(input, MEDIUM, 80);
        const thumb = await encode(input, THUMB, 78);
        const thumbPath = row.thumb_path ?? `${base(row.path)}_thumb.webp`;
        const mediumPath = row.medium_path ?? `${base(row.path)}_1024.webp`;
        if (!dryRun) {
          await upload(row.path, full.data);
          await upload(thumbPath, thumb.data);
          await upload(mediumPath, medium.data);
        }
        values = { width: full.info.width, height: full.info.height, thumb_path: thumbPath, medium_path: mediumPath };
        done.set(row.path, values);
      }
      if (!dryRun) {
        const { error: up } = await db.from("photos").update({ ...values, optimized_at: new Date().toISOString() }).eq("id", row.id);
        if (up) throw new Error(up.message);
      } else done.set(`skip:${row.id}`, true);
      processed++;
      if (processed % 10 === 0) console.log(`${processed} photos done…`);
    } catch (e) {
      failed++;
      done.set(`skip:${row.id}`, true);
      console.error(`Skipped ${row.id}: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (limit && processed >= limit) break;
}

console.log(`${dryRun ? "[dry run] " : ""}${processed} photos optimised, ${failed} skipped.${failed ? " Run again to retry the skipped ones." : ""}`);
