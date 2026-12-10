/** Display helpers for memory cards: the photo frame and the weather line. Pure, so they run in tests. */

/** Widest and tallest shapes shown cropped; beyond them (panoramas, phone screenshots) the photo is shown whole. */
const WIDE = 2.2;
const TALL = 0.56;

/**
 * The frame for a card photo. Landscape photos get their own shape (shorter), portraits a taller one
 * capped at 4:5; the CSS max-height then caps both. A very wide or very tall photo gets a 4:3 frame and
 * is contained in it.
 */
export function photoFrame(width: number | null | undefined, height: number | null | undefined): { ratio: string; contain: boolean } {
  if (!width || !height) return { ratio: "4 / 3", contain: false };
  const r = width / height;
  if (r > WIDE || r < TALL) return { ratio: r > WIDE ? "16 / 9" : "4 / 5", contain: true };
  return { ratio: (Math.round(Math.max(0.8, Math.min(1.9, r)) * 1000) / 1000).toString(), contain: false };
}

export type WeatherSnapshot = { code: number; tmin: number; tmax: number; label: string };

/** The stored snapshot, if it is well formed. */
export function weatherOf(json: unknown): WeatherSnapshot | null {
  if (!json || typeof json !== "object") return null;
  const w = json as Record<string, unknown>;
  if (typeof w.code !== "number" || typeof w.tmin !== "number" || typeof w.tmax !== "number" || typeof w.label !== "string") return null;
  return { code: w.code, tmin: w.tmin, tmax: w.tmax, label: w.label };
}

const deg = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(Math.round(n))}°`;

/** "−6° / −12° · Snow": the day's high and low, then the conditions. */
export function weatherText(w: WeatherSnapshot) {
  return `${deg(w.tmax)} / ${deg(w.tmin)} · ${w.label}`;
}
