"use client";
/**
 * MRZ autofill, entirely in the browser. The image is drawn on a canvas here and read by tesseract.js running
 * in a web worker; the worker, its WebAssembly core and the MRZ model are served from this app (public/tesseract,
 * public/tesseract-lang) and cached by the service worker, so it also works offline. The image and the text
 * read from it are never sent anywhere and never logged. The worker is terminated afterwards to free its memory.
 */
import { version as TESSERACT_VERSION } from "tesseract.js/package.json";
import { parseMrzText, type MrzRead } from "@/lib/mrz";
import { toJpegIfHeic } from "@/lib/upload";

const WORKER_PATH = `/tesseract/${TESSERACT_VERSION}/worker.min.js`;
const CORE_PATH = `/tesseract/${TESSERACT_VERSION}/`;
const LANG_PATH = "/tesseract-lang/mrz-v1";
const MRZ_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";
/** Wide enough for OCR-B at MRZ size, small enough to stay quick on a phone. */
const TARGET_WIDTH = 2000;

export const canReadMrz = (file: File) => /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(file.name) || file.type === "application/pdf";

async function pdfFirstPage(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(4, TARGET_WIDTH / base.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}

async function imageCanvas(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(await toJpegIfHeic(file));
  const scale = Math.min(3, TARGET_WIDTH / bmp.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas;
}

/** A grey copy of the lower part of the page, where the MRZ is. `from` is the fraction of the height to start at. */
function crop(src: HTMLCanvasElement, from: number): HTMLCanvasElement {
  const y = Math.round(src.height * from);
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height - y;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = "grayscale(1) contrast(1.4)";
  ctx.drawImage(src, 0, y, src.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export type MrzProgress = "loading" | "reading";

/** Reads the MRZ of a passport, ID card or residence permit (image or PDF). Null when none could be read. */
export async function readMrz(file: File, onProgress?: (p: MrzProgress) => void): Promise<MrzRead | null> {
  onProgress?.("loading");
  const page = file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? await pdfFirstPage(file) : await imageCanvas(file);
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const worker = await createWorker("mrz", OEM.LSTM_ONLY, {
    workerPath: WORKER_PATH,
    corePath: CORE_PATH,
    langPath: LANG_PATH,
    gzip: true,
    // Loaded from this app's own files, not wrapped in a blob from elsewhere.
    workerBlobURL: false,
    // Nothing of the document is logged.
    logger: () => {},
    errorHandler: () => {},
  });
  try {
    await worker.setParameters({ tessedit_char_whitelist: MRZ_CHARS, tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "0" });
    onProgress?.("reading");
    // The bottom of a passport page first; ID cards and photos taken from further away need more of it.
    for (const from of [0.6, 0.35, 0]) {
      const { data } = await worker.recognize(crop(page, from));
      const read = parseMrzText(data.text);
      if (read && (read.valid || from === 0)) return read;
      if (read && read.failed.length <= 1) return read;
    }
    return null;
  } finally {
    // Frees the worker and its WebAssembly memory.
    await worker.terminate();
    page.width = 0;
    page.height = 0;
  }
}
