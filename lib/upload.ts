"use client";
import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";
import { BUCKETS, MAX_UPLOAD_BYTES } from "@/lib/config";
import type { PhotoMeta } from "@/lib/validation";
import type { PhotoEntityType } from "@/lib/types";
import { IMAGE_PRESETS, type ImagePreset } from "@/lib/receipts";

export type UploadProgress = { name: string; progress: number; status: "queued" | "processing" | "uploading" | "done" | "error"; error?: string };

const isHeic = (f: File) => /image\/hei[cf]/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

/** Read date taken + GPS from EXIF (before compression strips it). */
export async function readPhotoExif(file: File) {
  try {
    const exifr = (await import("exifr")).default;
    const [meta, gps] = await Promise.all([
      exifr.parse(file, ["DateTimeOriginal", "CreateDate"]).catch(() => undefined) as Promise<{ DateTimeOriginal?: Date; CreateDate?: Date } | undefined>,
      exifr.gps(file).catch(() => undefined) as Promise<{ latitude?: number; longitude?: number } | undefined>,
    ]);
    const taken = meta?.DateTimeOriginal ?? meta?.CreateDate;
    return {
      taken_at: taken instanceof Date && !Number.isNaN(taken.getTime()) ? wallTime(taken) : null,
      lat: typeof gps?.latitude === "number" && Number.isFinite(gps.latitude) ? gps.latitude : null,
      lng: typeof gps?.longitude === "number" && Number.isFinite(gps.longitude) ? gps.longitude : null,
    };
  } catch {
    return { taken_at: null, lat: null, lng: null };
  }
}

/** The camera's wall-clock time (exifr reads it in the browser's zone), written as if it were UTC so the date never shifts. */
function wallTime(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}Z`;
}

export const TOO_LARGE = (name: string) => `${name} is over 25 MB. Export a smaller copy (or a JPEG instead of RAW) and try again.`;

/** Re-draws an image on a canvas: the output never carries EXIF or GPS, whatever the input had. */
async function reencode(blob: Blob, side: number, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process this image"))), "image/webp", quality));
}

/** Compression may hand back the input untouched (when it's already small): then it is re-encoded, so no metadata survives. */
async function stripped(out: Blob, source: Blob, side: number, quality: number) {
  if (out !== source && out.type === "image/webp") {
    const exifr = (await import("exifr")).default;
    const left = await exifr.parse(out, { tiff: true, gps: true, xmp: false, icc: false, iptc: false }).catch(() => undefined);
    if (!left) return out;
  }
  return reencode(source, side, quality);
}

export async function toJpegIfHeic(file: File): Promise<File> {
  if (!isHeic(file)) return file;
  const heic2any = (await import("heic2any")).default;
  const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
  const blob = Array.isArray(out) ? out[0]! : out;
  return new File([blob], file.name.replace(/\.(heic|heif)$/i, ".jpg"), { type: "image/jpeg" });
}

async function dimensions(blob: Blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const d = { width: bmp.width, height: bmp.height };
    bmp.close();
    return d;
  } catch {
    return { width: null, height: null };
  }
}

/** EXIF → HEIC convert → compress to WebP + thumbnail, sized by the preset. A receipt never keeps a location. */
export async function processImage(file: File, preset: ImagePreset = "photo") {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(TOO_LARGE(file.name));
  const p = IMAGE_PRESETS[preset];
  const read = await readPhotoExif(file);
  const exif = preset === "receipt" ? { ...read, lat: null, lng: null } : read;
  const source = await toJpegIfHeic(file);
  const full = await imageCompression(source, {
    maxWidthOrHeight: p.side,
    fileType: "image/webp",
    initialQuality: p.quality,
    maxSizeMB: p.maxMB,
    useWebWorker: true,
  });
  const thumb = await imageCompression(source, {
    maxWidthOrHeight: p.thumbSide,
    fileType: "image/webp",
    initialQuality: p.thumbQuality,
    maxSizeMB: p.thumbMB,
    useWebWorker: true,
  });
  const medium = p.mediumSide
    ? await imageCompression(source, { maxWidthOrHeight: p.mediumSide, fileType: "image/webp", initialQuality: p.mediumQuality, maxSizeMB: p.mediumMB, useWebWorker: true })
    : null;
  const [cleanFull, cleanThumb, cleanMedium] = await Promise.all([
    stripped(full, source, p.side, p.quality),
    stripped(thumb, source, p.thumbSide, p.thumbQuality),
    medium ? stripped(medium, source, p.mediumSide, p.mediumQuality) : Promise.resolve(null),
  ]);
  const dims = await dimensions(cleanFull);
  return { full: cleanFull, thumb: cleanThumb, medium: cleanMedium, exif, ...dims };
}

/**
 * Full manual-upload pipeline. Uploads up to 3 files in parallel with per-file progress.
 * Returns metadata for `savePhotos`.
 */
export async function uploadPhotos(
  userId: string,
  entityType: PhotoEntityType,
  entityId: string,
  files: File[],
  onProgress?: (index: number, p: UploadProgress) => void,
): Promise<PhotoMeta[]> {
  return (await uploadPhotosIndexed(userId, entityType, entityId, files, onProgress)).filter((r): r is PhotoMeta => Boolean(r));
}

/** Like uploadPhotos, keeping each file's place: null where that file failed. */
export async function uploadPhotosIndexed(
  userId: string,
  entityType: PhotoEntityType,
  entityId: string,
  files: File[],
  onProgress?: (index: number, p: UploadProgress) => void,
): Promise<(PhotoMeta | null)[]> {
  const supabase = createClient();
  const results: (PhotoMeta | null)[] = new Array(files.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < files.length) {
      const i = cursor++;
      const file = files[i]!;
      const report = (p: Partial<UploadProgress>) => onProgress?.(i, { name: file.name, progress: 0, status: "processing", ...p });
      try {
        report({ status: "processing", progress: 0.15 });
        const img = await processImage(file, entityType === "expense" ? "receipt" : "photo");
        report({ status: "uploading", progress: 0.55 });
        const id = crypto.randomUUID();
        const base = `${userId}/${entityType}/${entityId}/${id}`;
        const path = `${base}.webp`;
        const thumbPath = `${base}_thumb.webp`;
        const bucket = supabase.storage.from(BUCKETS.photos);
        const a = await bucket.upload(path, img.full, { contentType: "image/webp" });
        if (a.error) throw new Error(a.error.message);
        report({ status: "uploading", progress: 0.85 });
        const b = await bucket.upload(thumbPath, img.thumb, { contentType: "image/webp" });
        if (b.error) throw new Error(b.error.message);
        let mediumPath: string | null = null;
        if (img.medium) {
          const c = await bucket.upload(`${base}_1024.webp`, img.medium, { contentType: "image/webp" });
          if (!c.error) mediumPath = `${base}_1024.webp`;
        }
        results[i] = { path, thumb_path: thumbPath, medium_path: mediumPath, width: img.width, height: img.height, ...img.exif };
        report({ status: "done", progress: 1 });
      } catch (e) {
        report({ status: "error", progress: 1, error: e instanceof Error ? e.message : "Upload failed" });
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return results;
}

/** Upload an original document file to the private documents bucket. */
export async function uploadDocumentFile(userId: string, documentId: string, file: File) {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 25 MB");
  const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
  const path = `${userId}/document/${documentId}/${crypto.randomUUID()}.${ext}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(BUCKETS.documents).upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(error.message);
  return { path, name: file.name, mime: file.type || "application/octet-stream", size: file.size };
}

export const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.heif,.docx,application/pdf,image/jpeg,image/png,image/heic,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const IMAGE_ACCEPT = "image/*,.heic,.heif";
