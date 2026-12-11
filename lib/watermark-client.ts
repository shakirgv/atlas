import { tr } from "@/lib/i18n";
/**
 * Watermarked copies made in the browser: the file is fetched through its 5-minute link, stamped here and
 * saved as a new file. Nothing is uploaded, and the stored original stays as it was.
 */
import { toJpegIfHeic } from "@/lib/upload";
import { watermarkPdf } from "@/lib/watermark";

async function watermarkImage(file: File, text: string): Promise<Blob> {
  const bmp = await createImageBitmap(await toJpegIfHeic(file));
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const size = Math.max(16, Math.round(Math.min(canvas.width, canvas.height) / 22));
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(140, 26, 26, 0.24)";
  const w = ctx.measureText(text).width + size * 4;
  const diag = Math.hypot(canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-Math.PI / 6);
  for (let y = -diag; y < diag; y += size * 6) {
    for (let x = -diag; x < diag; x += w) ctx.fillText(text, x, y);
  }
  const png = file.type === "image/png";
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr("documents.watermark.failed")))), png ? "image/png" : "image/jpeg", 0.92));
}

/** Returns the copy and a file name for it, such as "Passport (watermarked).pdf". */
export async function makeWatermarkedCopy(url: string, meta: { name: string | null; mime: string | null; title: string }, text: string): Promise<{ blob: Blob; name: string }> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(tr("documents.watermark.fetchFailed"));
  const bytes = await res.arrayBuffer();
  const base = (meta.name?.replace(/\.[^.]+$/, "") || meta.title).slice(0, 80);
  if (meta.mime === "application/pdf") {
    const out = await watermarkPdf(bytes, text);
    return { blob: new Blob([out as BlobPart], { type: "application/pdf" }), name: `${base} (watermarked).pdf` };
  }
  if (meta.mime?.startsWith("image/")) {
    const blob = await watermarkImage(new File([bytes], meta.name ?? "image", { type: meta.mime }), text);
    return { blob, name: `${base} (watermarked).${blob.type === "image/png" ? "png" : "jpg"}` };
  }
  throw new Error(tr("documents.watermark.unsupported"));
}

export function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
