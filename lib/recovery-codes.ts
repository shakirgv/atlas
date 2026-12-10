/** Authenticator recovery codes: 10 codes like "K7QX-M2PA-9RTD", shown once. Pure, for tests. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

export const RECOVERY_CODE_COUNT = 10;

/** One code from 12 random bytes' worth of choices (about 60 bits). */
export function formatRecoveryCode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < 12; i++) s += ALPHABET[bytes[i]! % ALPHABET.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

/** What a typed code is compared as: upper case, without spaces or dashes. */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export const looksLikeRecoveryCode = (input: string) => /^[A-Z0-9]{12}$/.test(input.toUpperCase().replace(/[\s-]/g, ""));

export type RecoveryStatus = { available: boolean; ready: boolean; total: number; left: number };
