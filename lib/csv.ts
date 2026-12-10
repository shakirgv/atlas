/** Shared CSV helpers: reading reuses the tested parser of the Google import; writing quotes as RFC 4180 does. */
export { parseCsvRecords } from "@/lib/google-import";

/** One cell, quoted when it holds a comma, a quote or a line break. */
export function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/** Saves text as a file in the browser. */
export function downloadText(text: string, filename: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
