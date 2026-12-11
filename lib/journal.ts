import { tr } from "@/lib/i18n";
/** Options for the printable trip journal, read from the page URL. */

export const JOURNAL_PHOTOS = [
  { value: "all", get label() { return tr("common.all"); } },
  { value: "covers", get label() { return tr("memories.journal.photosCovers"); } },
  { value: "none", get label() { return tr("common.none"); } },
] as const;
export type JournalPhotos = (typeof JOURNAL_PHOTOS)[number]["value"];

export const JOURNAL_SIZES = {
  A4: { width: "210mm", height: "297mm", margin: "16mm" },
  A5: { width: "148mm", height: "210mm", margin: "12mm" },
} as const;
export type JournalSize = keyof typeof JOURNAL_SIZES;

export type JournalOptions = { photos: JournalPhotos; size: JournalSize };

export function parseJournalOptions(sp: Record<string, string | string[] | undefined>): JournalOptions {
  const photos = JOURNAL_PHOTOS.some((p) => p.value === sp.photos) ? (sp.photos as JournalPhotos) : "all";
  const size = sp.size === "A5" ? "A5" : "A4";
  return { photos, size };
}

/** Up to four photos a memory, its cover first; one with "covers only"; none with "none". */
export function journalPhotos<T>(photos: T[], mode: JournalPhotos): T[] {
  if (mode === "none") return [];
  return photos.slice(0, mode === "covers" ? 1 : 4);
}
