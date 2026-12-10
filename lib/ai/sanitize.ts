/**
 * Data the AI must never see. Tool handlers don't select these columns in the first place;
 * this scrub is the second line, run over every tool output before it reaches the model.
 */
export const FORBIDDEN_KEYS = [
  // documents and their files
  "document_id",
  "document",
  "documents",
  "file_path",
  "file_name",
  "mime_type",
  "size_bytes",
  "reference_no",
  "document_number",
  "passport_number",
  "issue_date",
  "expiry_date",
  // vault, PINs and passphrases
  "pin",
  "pin_hash",
  "passphrase",
  "vault",
  "salt",
  "secret",
  // loyalty, sessions, share links
  "loyalty_number",
  "loyalty_no",
  "member_number",
  "token",
  "access_token",
  "refresh_token",
  "session",
  "share_token",
  // contact details
  "email",
  "phone",
  "contact",
  "contacts",
  "emergency_contacts",
  // SOS: medical card and insurance policy details
  "medical",
  "medical_card",
  "medical_cards",
  "insurer",
  "hotline",
  "policy_number",
] as const;

const forbidden = new Set<string>(FORBIDDEN_KEYS);

export function scrub<T>(value: T): T {
  if (Array.isArray(value)) return value.map(scrub) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!forbidden.has(k.toLowerCase())) out[k] = scrub(v);
    return out as T;
  }
  return value;
}

/** All keys anywhere in a value, for tests and assertions. */
export function keysDeep(value: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysDeep(v, acc));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      acc.add(k);
      keysDeep(v, acc);
    }
  }
  return acc;
}

/** Wraps outside content so the model reads it as data. See the system prompt's rule on untrusted blocks. */
export function untrusted(source: string, text: string) {
  return `<untrusted source="${source.replace(/"/g, "")}">\n${text.replaceAll("</untrusted>", "")}\n</untrusted>`;
}
