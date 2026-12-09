/** Shown between two notes that were merged into one. */
export const NOTES_DIVIDER = "\n\n---\n\n";

/**
 * A country has one notes field: the stop's notes. Essentials once kept its own "My notes"; until
 * migration 016 moves that text across, it is shown after the stop's notes, never twice.
 */
export function combinedNotes(countryNotes: string | null | undefined, essentialsNotes: string | null | undefined): string | null {
  const a = countryNotes?.trim() ?? "";
  const b = essentialsNotes?.trim() ?? "";
  if (!b || a.includes(b)) return a || null;
  return a ? `${a}${NOTES_DIVIDER}${b}` : b;
}

/** The first lines of the notes, for a preview, and whether anything was left out. */
export function notesPreview(notes: string | null | undefined, lines = 6): { text: string; more: boolean } {
  const all = (notes ?? "").trim().split("\n");
  return { text: all.slice(0, lines).join("\n"), more: all.length > lines };
}
