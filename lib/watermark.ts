import { tr } from "@/lib/i18n";
/**
 * Diagonal, repeated watermark text over a document. Runs in the browser (export and share) and on the
 * server (emergency copies); the stored original is never changed, only the copy that is handed out.
 */
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

export { WATERMARK_PURPOSES, WATERMARKABLE_MIME, canWatermarkOnServer, watermarkText } from "@/lib/watermark-text";

/** The standard PDF fonts only cover Western European letters: anything else becomes "?" rather than failing. */
export function encodableText(font: Pick<PDFFont, "encodeText">, text: string) {
  return [...text]
    .map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return "?";
      }
    })
    .join("");
}

/** Positions of the repeated text: a grid wide enough to cover the page once rotated 30°. */
export function tilePositions(width: number, height: number, textWidth: number, fontSize: number) {
  const stepX = textWidth + fontSize * 4;
  const stepY = fontSize * 6;
  const out: { x: number; y: number }[] = [];
  for (let y = -height; y < height * 1.5; y += stepY) {
    for (let x = -width; x < width * 1.5; x += stepX) out.push({ x, y });
  }
  return out;
}

function stampPage(page: PDFPage, font: PDFFont, text: string) {
  const { width, height } = page.getSize();
  const fontSize = Math.max(12, Math.min(width, height) / 22);
  const textWidth = font.widthOfTextAtSize(text, fontSize);
  for (const { x, y } of tilePositions(width, height, textWidth, fontSize)) {
    page.drawText(text, { x, y, size: fontSize, font, color: rgb(0.55, 0.1, 0.1), opacity: 0.22, rotate: degrees(30) });
  }
}

/** A watermarked copy of a PDF. Password-protected PDFs can't be changed and are refused. */
export async function watermarkPdf(bytes: Uint8Array | ArrayBuffer, text: string): Promise<Uint8Array> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes);
  } catch {
    throw new Error(tr("documents.watermark.protectedPdf"));
  }
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = encodableText(font, text);
  for (const page of doc.getPages()) stampPage(page, font, safe);
  return doc.save();
}

/** A JPEG or PNG placed on a page of its own size, then watermarked like a PDF. */
export async function imageToWatermarkedPdf(bytes: Uint8Array | ArrayBuffer, mime: string, text: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const image = mime === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const page = doc.addPage([image.width, image.height]);
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  stampPage(page, font, encodableText(font, text));
  return doc.save();
}
