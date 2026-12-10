"use client";
import type { ParsedReceipt } from "@/lib/receipt-parse";

const MAX_SIDE = 1600;

/** A photo or a PDF's first page as a JPEG no wider or taller than 1600 px, in base64, for the AI. */
export async function receiptImage(file: File): Promise<{ mediaType: "image/jpeg"; base64: string }> {
  const canvas = document.createElement("canvas");
  if (file.type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const page = await (await task.promise).getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, MAX_SIDE / Math.max(base.width, base.height)) });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    await task.destroy();
  } else {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
  }
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return { mediaType: "image/jpeg", base64: url.slice(url.indexOf(",") + 1) };
}

/** Sends the receipt to the scan route. Errors come back as a message for the form, never thrown. */
export async function scanReceipt(file: File): Promise<{ ok: true; receipt: ParsedReceipt } | { ok: false; error: string }> {
  try {
    const image = await receiptImage(file);
    const res = await fetch("/api/budget/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(image) });
    const json = (await res.json()) as { receipt?: ParsedReceipt; error?: string };
    if (!res.ok || !json.receipt) return { ok: false, error: json.error ?? "Couldn't read that receipt. Fill in the form by hand." };
    return { ok: true, receipt: json.receipt };
  } catch {
    return { ok: false, error: "Couldn't read that receipt. Fill in the form by hand." };
  }
}
