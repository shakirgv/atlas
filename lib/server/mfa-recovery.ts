import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { formatRecoveryCode, normalizeRecoveryCode, RECOVERY_CODE_COUNT } from "@/lib/recovery-codes";

/**
 * Recovery codes for the authenticator. Only HMAC hashes of the codes are stored. The authenticator's
 * key is kept encrypted (AES-256-GCM) with a key derived from a server-only secret, so a recovery code
 * can finish a sign-in in place of the phone. Neither table is readable by a signed-in session: only the
 * service-role client here touches them. Nothing here is ever logged or returned to the browser except
 * the codes themselves, once, right after they are made.
 */
export const recoveryAvailable = () => isSharingEnabled() && Boolean(serverSecret());

function serverSecret() {
  return process.env.MFA_RECOVERY_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function key(purpose: string) {
  return Buffer.from(hkdfSync("sha256", serverSecret(), "atlas-mfa-recovery", purpose, 32));
}

export function hashRecoveryCode(userId: string, code: string) {
  return createHmac("sha256", key("code-hash")).update(`${userId}:${normalizeRecoveryCode(code)}`).digest("hex");
}

function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("secret-enc"), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

function decrypt(sealed: string) {
  const [iv, tag, data] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key("secret-enc"), iv!);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(data!), d.final()]).toString("utf8");
}

/** Kept while the authenticator is being set up; replaced by every new setup. */
export async function storeAuthenticatorKey(userId: string, factorId: string, secret: string) {
  if (!recoveryAvailable()) return;
  const db = createAdminClient();
  const { error } = await db.from("mfa_recovery_secrets").upsert({ user_id: userId, factor_id: factorId, secret_enc: encrypt(secret) });
  if (error) throw new Error(error.message);
}

/** New codes replace every old one. Returns the plain codes: show them once, never store them. */
export async function issueRecoveryCodes(userId: string): Promise<string[]> {
  const db = createAdminClient();
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => formatRecoveryCode(randomBytes(12)));
  const del = await db.from("mfa_recovery_codes").delete().eq("user_id", userId);
  if (del.error) throw new Error(del.error.message);
  const ins = await db.from("mfa_recovery_codes").insert(codes.map((c) => ({ user_id: userId, code_hash: hashRecoveryCode(userId, c) })));
  if (ins.error) throw new Error(ins.error.message);
  return codes;
}

export type { RecoveryStatus } from "@/lib/recovery-codes";
import type { RecoveryStatus } from "@/lib/recovery-codes";

export async function recoveryStatus(userId: string): Promise<RecoveryStatus> {
  if (!recoveryAvailable()) return { available: false, ready: false, total: 0, left: 0 };
  const db = createAdminClient();
  const [codes, secret] = await Promise.all([db.from("mfa_recovery_codes").select("used_at").eq("user_id", userId), db.from("mfa_recovery_secrets").select("user_id").eq("user_id", userId).maybeSingle()]);
  if (codes.error || secret.error) return { available: false, ready: false, total: 0, left: 0 };
  const total = codes.data.length;
  return { available: true, ready: Boolean(secret.data) && total > 0, total, left: codes.data.filter((c) => !c.used_at).length };
}

/**
 * Spends one code. The update only succeeds while the code is unused, so two requests can't both use it.
 * Returns the authenticator key and factor to finish the sign-in with, or null.
 */
export async function spendRecoveryCode(userId: string, code: string): Promise<{ factorId: string; secret: string } | null> {
  if (!recoveryAvailable()) return null;
  const db = createAdminClient();
  const hash = hashRecoveryCode(userId, code);
  const { data: used, error } = await db.from("mfa_recovery_codes").update({ used_at: new Date().toISOString() }).eq("user_id", userId).eq("code_hash", hash).is("used_at", null).select("id");
  if (error || !used?.length) return null;
  const { data: row } = await db.from("mfa_recovery_secrets").select("factor_id, secret_enc").eq("user_id", userId).maybeSingle();
  if (!row) return null;
  try {
    return { factorId: row.factor_id, secret: decrypt(row.secret_enc) };
  } catch {
    return null;
  }
}

/** Gives a code back when the sign-in it started couldn't finish. */
export async function unspendRecoveryCode(userId: string, code: string) {
  if (!recoveryAvailable()) return;
  await createAdminClient().from("mfa_recovery_codes").update({ used_at: null }).eq("user_id", userId).eq("code_hash", hashRecoveryCode(userId, code));
}

/** Whether the server holds the authenticator's key (setups made before recovery codes existed don't). */
export async function hasAuthenticatorKey(userId: string) {
  if (!recoveryAvailable()) return false;
  const { data } = await createAdminClient().from("mfa_recovery_secrets").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

/** Turning the authenticator off removes its key and every code. */
export async function forgetRecovery(userId: string) {
  if (!recoveryAvailable()) return;
  const db = createAdminClient();
  await Promise.all([db.from("mfa_recovery_codes").delete().eq("user_id", userId), db.from("mfa_recovery_secrets").delete().eq("user_id", userId)]);
}
