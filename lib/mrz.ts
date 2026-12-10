/**
 * Reading a machine-readable zone (MRZ) from OCR text: finds the lines, parses them with a check-digit
 * validating parser and says which fields failed their checksum. Pure: browser and tests. Nothing here
 * ever leaves the browser: no upload, no AI, no logging of the values.
 */
import { parse } from "mrz";
import { COUNTRIES } from "@/lib/countries";

export type MrzField = "number" | "expiry" | "nationality" | "name" | "birth";

export type MrzRead = {
  format: "TD1" | "TD2" | "TD3";
  /** P = passport, I/A/C = ID cards and similar. */
  documentCode: string | null;
  number: string | null;
  expiry: string | null;
  /** Only some formats carry an issue date; most passports don't, so this is usually null. */
  issue: string | null;
  /** ISO alpha-2 when known, else the three letters as read. */
  nationality: string | null;
  surname: string | null;
  givenNames: string | null;
  /** Fields whose check digit (or the composite check) failed: shown highlighted, to check by eye. */
  failed: MrzField[];
  valid: boolean;
};

const FORMATS = [
  { format: "TD3", lines: 2, length: 44 },
  { format: "TD2", lines: 2, length: 36 },
  { format: "TD1", lines: 3, length: 30 },
] as const;

/** OCR lines that look like MRZ: long runs of A–Z, 0–9 and "<", spaces and look-alike chevrons cleaned up. */
export function mrzCandidateLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.toUpperCase().replace(/[«‹＜]/g, "<").replace(/\s+/g, ""))
    .filter((l) => l.length >= 25 && /^[A-Z0-9<]+$/.test(l) && l.includes("<"));
}

const fit = (line: string, length: number) => (line.length >= length ? line.slice(0, length) : line.padEnd(length, "<"));

/** "YYMMDD" as an ISO date. An expiry is always this century; a birth date in the future means last century. */
export function mrzDate(value: string | null | undefined, kind: "expiry" | "birth" | "issue" = "expiry", today = new Date()): string | null {
  if (!value || !/^\d{6}$/.test(value)) return null;
  const yy = Number(value.slice(0, 2));
  const mm = Number(value.slice(2, 4));
  const dd = Number(value.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  let year = 2000 + yy;
  if (kind !== "expiry" && year > today.getUTCFullYear()) year -= 100;
  return `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

/** "AZE" → "AZ". The MRZ uses "D" for Germany. */
export function alpha2Of(alpha3: string | null | undefined): string | null {
  const code = alpha3?.replace(/</g, "").trim().toUpperCase();
  if (!code) return null;
  if (code === "D") return "DE";
  return COUNTRIES.find((c) => c.cca3 === code)?.cca2 ?? code;
}

const FIELD_OF: Record<string, MrzField> = {
  documentNumber: "number",
  documentNumberCheckDigit: "number",
  expirationDate: "expiry",
  expirationDateCheckDigit: "expiry",
  nationality: "nationality",
  birthDate: "birth",
  birthDateCheckDigit: "birth",
  lastName: "name",
  firstName: "name",
};

/** Parses one set of lines. Null when the lines aren't an MRZ at all. */
function tryParse(lines: string[], format: MrzRead["format"]): MrzRead | null {
  let res: ReturnType<typeof parse>;
  try {
    res = parse(lines, { autocorrect: true });
  } catch {
    return null;
  }
  if (res.format !== format) return null;
  const failed = new Set<MrzField>();
  for (const d of res.details) {
    if (d.valid || !d.field) continue;
    const f = FIELD_OF[d.field];
    if (f) failed.add(f);
    // The composite check covers number, birth and expiry together: any of them may be the wrong one.
    if (d.field === "compositeCheckDigit") ["number", "expiry", "birth"].forEach((x) => failed.add(x as MrzField));
  }
  const f = res.fields;
  return {
    format,
    documentCode: f.documentCode?.replace(/</g, "") || null,
    number: (res.documentNumber ?? f.documentNumber)?.replace(/</g, "") || null,
    expiry: mrzDate(f.expirationDate, "expiry"),
    issue: mrzDate(f.issueDate, "issue"),
    nationality: alpha2Of(f.nationality),
    surname: f.lastName?.trim() || null,
    givenNames: f.firstName?.trim() || null,
    failed: [...failed],
    valid: res.valid,
  };
}

/** The best MRZ in a block of OCR text: the format whose fields check out best. Null when none is found. */
export function parseMrzText(text: string): MrzRead | null {
  const lines = mrzCandidateLines(text);
  let best: MrzRead | null = null;
  for (const spec of FORMATS) {
    if (lines.length < spec.lines) continue;
    // The MRZ is at the bottom of the page: try the last lines first, then any run of the right count.
    for (let end = lines.length; end >= spec.lines; end--) {
      const chunk = lines.slice(end - spec.lines, end);
      if (chunk.some((l) => Math.abs(l.length - spec.length) > 4)) continue;
      const read = tryParse(chunk.map((l) => fit(l, spec.length)), spec.format);
      if (!read || !read.number) continue;
      if (!best || read.failed.length < best.failed.length || (read.valid && !best.valid)) best = read;
      if (read.valid) return read;
    }
  }
  return best;
}
