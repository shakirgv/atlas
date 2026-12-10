import "server-only";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashPin, hashToken, newSalt } from "@/lib/vault-crypto";

/**
 * Emergency access links. The visitor has no account, so every check happens here on the server with the
 * service-role client, and every query is scoped by the link record (its owner and its document ids).
 * Stored: only hashes of the link token, the 6-digit code and the visitor's session.
 */

export const EMERGENCY_EXPIRY_HOURS = [24, 72, 168] as const;
export const EMERGENCY_MAX_DOCS = 20;
/** Wrong-code limits live in migration 027 (atlas_emergency_claim): 5 tries, then 15 minutes; 20 in all revoke. */
export const EMERGENCY_SESSION_MINUTES = 30;
export const emergencyCookie = (linkId: string) => `atlas_em_${linkId.replace(/-/g, "").slice(0, 16)}`;

export function newEmergencySecrets() {
  const token = randomBytes(32).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { token, tokenHash: hashToken(token), code, salt: newSalt() };
}

export const hashEmergencyCode = (code: string, salt: string) => hashPin(code, salt);

type Admin = ReturnType<typeof createAdminClient>;
export type EmergencyLinkRow = {
  id: string;
  user_id: string;
  code_hash: string;
  code_salt: string;
  document_ids: string[];
  expires_at: string;
  revoked_at: string | null;
  access_count: number;
  failed_attempts: number;
  locked_until: string | null;
  session_hash: string | null;
  session_until: string | null;
  created_at: string;
};

export type LinkState = { kind: "missing" } | { kind: "closed" } | { kind: "open"; link: EmergencyLinkRow };

/** Malformed, unknown, expired and revoked links all look the same to a visitor. */
export async function findEmergencyLink(admin: Admin, token: string): Promise<LinkState> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { kind: "missing" };
  const { data } = await admin.from("emergency_links").select("*").eq("token_hash", hashToken(token)).maybeSingle();
  if (!data) return { kind: "missing" };
  if (data.revoked_at || new Date(data.expires_at).getTime() <= Date.now()) return { kind: "closed" };
  return { kind: "open", link: data as EmergencyLinkRow };
}

/** Whether this visitor's cookie is the link's current session. */
export function sessionValid(link: EmergencyLinkRow, sessionToken: string | undefined) {
  if (!sessionToken || !link.session_hash || !link.session_until) return false;
  if (new Date(link.session_until).getTime() <= Date.now()) return false;
  const a = Buffer.from(hashToken(sessionToken), "hex");
  const b = Buffer.from(link.session_hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type CodeCheck = { ok: true; session: string } | { ok: false; reason: "paused" | "wrong" | "unavailable" };

/**
 * Checks a code. A try is claimed in the database first (atomically, so parallel requests can't get more
 * guesses): every 5th wrong code pauses the link for 15 minutes and the 20th revokes it. A right code
 * gives its try back and starts a 30-minute session for this visitor.
 */
export async function checkEmergencyCode(admin: Admin, link: EmergencyLinkRow, code: string): Promise<CodeCheck> {
  const { data: claimed, error } = await admin.rpc("atlas_emergency_claim", { p_id: link.id });
  if (error) return { ok: false, reason: "unavailable" };
  if (!claimed) return { ok: false, reason: "paused" };
  const attempt = Buffer.from(await hashEmergencyCode(code, link.code_salt), "hex");
  const stored = Buffer.from(link.code_hash, "hex");
  const right = /^\d{6}$/.test(code) && attempt.length === stored.length && timingSafeEqual(attempt, stored);
  if (!right) return { ok: false, reason: "wrong" };
  const session = randomBytes(32).toString("base64url");
  const res = await admin.rpc("atlas_emergency_success", { p_id: link.id, p_session_hash: hashToken(session), p_minutes: EMERGENCY_SESSION_MINUTES });
  if (res.error) return { ok: false, reason: "unavailable" };
  return { ok: true, session };
}
