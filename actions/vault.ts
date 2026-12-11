"use server";
import { tr } from "@/lib/i18n";
import { cookies } from "next/headers";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import type { Database } from "@/lib/database.types";
import { VAULT_COOKIE } from "@/lib/vault";
import { hashPin, newSalt, newUnlockToken } from "@/lib/vault-crypto";
import { LOCK_TIMEOUTS, PIN_PATTERN } from "@/lib/vault-mask";
import { fail, MIGRATION_027, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import { logActivity } from "@/lib/server/activity";

const pinSchema = z.string().regex(PIN_PATTERN, { error: () => tr("errors.server.vault.aPinIs4To") });

async function setCookie(token: string) {
  // The database decides when it expires; this only has to outlive the longest timeout.
  (await cookies()).set(VAULT_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 86400 });
}

export type UnlockResult = { unlocked: boolean; lockedUntil: string | null; attemptsLeft: number };

export async function unlockVault(pin: string): Promise<ActionResult<UnlockResult>> {
  try {
    const { supabase, user } = await requireUser();
    const value = pinSchema.parse(pin);
    const status = must(await supabase.rpc("atlas_vault_status").single());
    if (!status.has_pin || !status.pin_salt) throw new Error(tr("errors.server.vault.noPinIsSet"));
    const { token, tokenHash } = newUnlockToken();
    const res = must(await supabase.rpc("atlas_pin_check", { p_hash: await hashPin(value, status.pin_salt), p_token_hash: tokenHash }).single());
    if (res.ok) {
      await setCookie(token);
      refreshAll();
    } else if (res.locked_until) await logActivity(supabase, user.id, { category: "security", action: "PIN locked after wrong attempts", detail: `Locked until ${res.locked_until.slice(11, 16)} UTC` });
    else await logActivity(supabase, user.id, { category: "security", action: "Wrong PIN", detail: `${res.attempts_left} tries left` });
    return ok({ unlocked: res.ok, lockedUntil: res.locked_until, attemptsLeft: res.attempts_left });
  } catch (e) {
    return fail(e);
  }
}

/** Takes effect at once: the token stops working in the database, whatever the cookie says. */
export async function lockVault(): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.rpc("atlas_vault_lock"));
    (await cookies()).delete(VAULT_COOKIE);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * Proves the password with a separate short-lived session and saves through it. Its fresh password
 * timestamp is what the database asks for, and the browser's own session is left as it was, so a
 * two-factor session isn't dropped back to one factor by signing in again.
 */
async function withFreshPassword(email: string | undefined, password: string, run: (client: ReturnType<typeof createPlainClient<Database>>) => PromiseLike<{ error: { message: string } | null }>) {
  if (!email) throw new Error(tr("validation.noEmail"));
  const client = createPlainClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(tr("validation.passwordWrong"));
  try {
    const res = await run(client);
    if (res.error) throw new Error(res.error.message);
  } finally {
    await client.auth.signOut({ scope: "local" });
  }
}

export async function setVaultPin(input: { password: string; pin: string }): Promise<ActionResult> {
  try {
    const { user } = await requireUser();
    const d = z.object({ password: z.string().min(1, { error: () => tr("validation.passwordRequired") }), pin: pinSchema }).parse(input);
    const salt = newSalt();
    const hash = await hashPin(d.pin, salt);
    await withFreshPassword(user.email, d.password, (client) => client.rpc("atlas_pin_set", { p_hash: hash, p_salt: salt, p_length: d.pin.length }));
    (await cookies()).delete(VAULT_COOKIE);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function removeVaultPin(input: { password: string }): Promise<ActionResult> {
  try {
    const { user } = await requireUser();
    const d = z.object({ password: z.string().min(1, { error: () => tr("validation.passwordRequired") }) }).parse(input);
    await withFreshPassword(user.email, d.password, (client) => client.rpc("atlas_pin_set", { p_hash: null, p_salt: null, p_length: null }));
    (await cookies()).delete(VAULT_COOKIE);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function setLockTimeout(minutes: number): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const value = z.number().refine((n) => (LOCK_TIMEOUTS as readonly number[]).includes(n), { error: () => tr("errors.server.vault.pick15Or15") }).parse(minutes);
    const res = await supabase.from("settings").upsert({ user_id: user.id, lock_timeout_minutes: value }, { onConflict: "user_id" });
    // 1 hour is allowed from migration 027 on: before it the database's check refuses it.
    if (res.error?.code === "23514") throw new Error(MIGRATION_027());
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
