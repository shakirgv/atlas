/** Watermark presets and the files that can be stamped: kept apart from pdf-lib so pages can import them cheaply. */
export const WATERMARK_PURPOSES = ["For visa application only", "For hotel check-in only", "For car rental only", "For bank / identity check only", "Copy: not valid for travel"] as const;

export const WATERMARKABLE_MIME = ["application/pdf", "image/jpeg", "image/png"] as const;
export const canWatermarkOnServer = (mime: string | null | undefined) => (WATERMARKABLE_MIME as readonly string[]).includes(mime ?? "");

/** "For hotel check-in only · 10 Dec 2026". */
export function watermarkText(purpose: string, date: string) {
  return `${purpose.trim()} · ${date}`;
}
