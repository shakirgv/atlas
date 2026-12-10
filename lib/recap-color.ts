/**
 * Accent colours for recap slides, taken from each slide's main photo. The picking is pure (tested); reading
 * pixels from an image happens in components/recap/use-accent.ts. A colour is used only when it passes WCAG AA
 * against the slide's dark background; otherwise the slide keeps the default palette.
 */

export type Rgb = [number, number, number];

/** The default recap palette: the dark export palette (lib/map-export.ts). */
export const RECAP_BG = "#0D1117";
export const RECAP_INK = "#F2EFE9";
export const RECAP_MUTED = "#8E99A8";
export const RECAP_ACCENT = "#FF6B45";
/** Large text (the big numbers) needs 3:1, body text 4.5:1. Accents are used for both, so 4.5. */
export const AA_CONTRAST = 4.5;

export const toHex = ([r, g, b]: Rgb) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function fromHex(hex: string): Rgb {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: Rgb) {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255].map(Math.round) as Rgb;
}

/**
 * The dominant vivid colour of some pixels (RGBA bytes): pixels are bucketed by hue, weighted by saturation,
 * and the heaviest bucket's average wins. Grey, near-black and near-white pixels don't vote. Null when the
 * picture has no real colour.
 */
export function dominantColor(pixels: Uint8ClampedArray | number[]): Rgb | null {
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 255) < 128) continue;
    const rgb: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    const [h, s, l] = toHsl(rgb);
    if (s < 0.25 || l < 0.12 || l > 0.9) continue;
    const key = Math.floor(h / 24);
    const w = s * (1 - Math.abs(l - 0.5));
    const b = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
    buckets.set(key, { w: b.w + w, r: b.r + rgb[0] * w, g: b.g + rgb[1] * w, b: b.b + rgb[2] * w });
  }
  const best = [...buckets.values()].sort((a, b) => b.w - a.w)[0];
  return best && best.w > 0 ? [best.r / best.w, best.g / best.w, best.b / best.w].map(Math.round) as Rgb : null;
}

/**
 * A colour readable on the dark slide: the photo's colour, lightened step by step until it passes AA
 * (keeping its hue). Null when no step passes or the colour is too dull to be an accent.
 */
export function readableAccent(color: Rgb | null, bg: string = RECAP_BG): string | null {
  if (!color) return null;
  const back = fromHex(bg);
  const [h, s0, l0] = toHsl(color);
  if (s0 < 0.25) return null;
  const s = Math.max(s0, 0.55);
  for (let l = Math.max(l0, 0.45); l <= 0.82; l += 0.03) {
    const c = fromHsl(h, s, l);
    if (contrastRatio(c, back) >= AA_CONTRAST) return toHex(c);
  }
  return null;
}

/** The accent for a slide: from its photo when that passes AA, else the default. */
export const accentFor = (color: Rgb | null) => readableAccent(color) ?? RECAP_ACCENT;
