import { describe, expect, it } from "vitest";
import { accentFor, AA_CONTRAST, contrastRatio, dominantColor, fromHex, RECAP_ACCENT, RECAP_BG, readableAccent, toHex } from "@/lib/recap-color";

const fill = (rgb: [number, number, number], n: number) => Array.from({ length: n }, () => [...rgb, 255]).flat();

describe("recap colours", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
    expect(contrastRatio(fromHex("#777777"), fromHex("#777777"))).toBe(1);
  });

  it("finds the dominant vivid colour and ignores greys", () => {
    const pixels = [...fill([20, 120, 220], 30), ...fill([128, 128, 128], 200), ...fill([230, 60, 40], 5)];
    const c = dominantColor(pixels)!;
    expect(c[2]).toBeGreaterThan(c[0]);
    expect(dominantColor(fill([128, 128, 128], 50))).toBeNull();
  });

  it("lightens until the accent passes AA on the dark slide, or falls back", () => {
    const accent = readableAccent([20, 40, 120])!;
    expect(contrastRatio(fromHex(accent), fromHex(RECAP_BG))).toBeGreaterThanOrEqual(AA_CONTRAST);
    expect(readableAccent(null)).toBeNull();
    expect(accentFor([120, 120, 125])).toBe(RECAP_ACCENT);
    expect(toHex([255, 0, 16])).toBe("#FF0010");
  });
});
