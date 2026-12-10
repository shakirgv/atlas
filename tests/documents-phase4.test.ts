import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { canWatermarkOnServer, encodableText, imageToWatermarkedPdf, tilePositions, watermarkPdf, watermarkText } from "@/lib/watermark";
import { LOCK_TIMEOUTS, lockTimeoutLabel } from "@/lib/vault-mask";

async function samplePdf(pages = 2) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 50, y: 800 });
  return doc.save();
}

// A 1×1 PNG.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

describe("Watermark", () => {
  it("stamps every page and leaves the original bytes untouched", async () => {
    const original = await samplePdf(2);
    const before = original.slice();
    const out = await watermarkPdf(original, watermarkText("For hotel check-in only", "10 Dec 2026"));
    expect(original).toEqual(before);
    expect(out.length).toBeGreaterThan(original.length);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
  });

  it("turns a PNG into a one-page watermarked PDF", async () => {
    const out = await imageToWatermarkedPdf(PNG, "image/png", "Emergency copy · 10 Dec 2026");
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });

  it("refuses a file that is not a PDF", async () => {
    await expect(watermarkPdf(new TextEncoder().encode("not a pdf"), "x")).rejects.toThrow(/can't be watermarked/);
  });

  it("replaces letters the standard font can't draw", async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    expect(encodableText(font, "Bakı · Ərzaq")).toBe("Bak? · ?rzaq");
  });

  it("covers the whole page with repeated text", () => {
    const tiles = tilePositions(595, 842, 200, 20);
    expect(tiles.length).toBeGreaterThan(20);
    expect(tiles.some((t) => t.x < 0 && t.y < 0)).toBe(true);
    expect(tiles.some((t) => t.x > 595 && t.y > 842)).toBe(true);
  });

  it("only offers server watermarking for PDF, JPEG and PNG", () => {
    expect(canWatermarkOnServer("application/pdf")).toBe(true);
    expect(canWatermarkOnServer("image/png")).toBe(true);
    expect(canWatermarkOnServer("image/heic")).toBe(false);
    expect(canWatermarkOnServer(null)).toBe(false);
  });
});

describe("PIN auto-lock", () => {
  it("offers 1, 5, 15 minutes and 1 hour", () => {
    expect([...LOCK_TIMEOUTS]).toEqual([1, 5, 15, 60]);
    expect(LOCK_TIMEOUTS.map(lockTimeoutLabel)).toEqual(["1 minute", "5 minutes", "15 minutes", "1 hour"]);
    expect(lockTimeoutLabel(30)).toBe("30 minutes");
  });
});
