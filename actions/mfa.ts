"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import { forgetRecovery, hasAuthenticatorKey, issueRecoveryCodes, unspendRecoveryCode, recoveryAvailable, recoveryStatus, spendRecoveryCode, storeAuthenticatorKey, type RecoveryStatus } from "@/lib/server/mfa-recovery";
import { looksLikeRecoveryCode } from "@/lib/recovery-codes";
import { totp } from "@/lib/totp";
import { logActivity } from "@/lib/server/activity";
import { adoptCookieLocale } from "@/lib/server/adopt-locale";

const codeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your app");

/** Starts enrollment. An earlier attempt that was never confirmed is cleared first. */
export async function startMfaEnroll(): Promise<ActionResult<{ factorId: string; qr: string; secret: string }>> {
  try {
    const { supabase, user } = await requireUser();
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const f of factors?.all ?? []) {
      if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Atlas", issuer: "Atlas" });
    if (error) throw new Error(error.message);
    // Kept encrypted on the server so a recovery code can stand in for the phone later.
    await storeAuthenticatorKey(user.id, data.id, data.totp.secret).catch(() => undefined);
    return ok({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  } catch (e) {
    return fail(e);
  }
}

/** The first code proves the app is set up, and moves this session to two-factor. Returns the recovery codes, once. */
export async function confirmMfaEnroll(factorId: string, code: string): Promise<ActionResult<{ codes: string[] }>> {
  try {
    const { supabase, user } = await requireUser();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: z.uuid().parse(factorId), code: codeSchema.parse(code) });
    if (error) throw new Error("That code didn't work. Check your app and try again.");
    const codes = recoveryAvailable() ? await issueRecoveryCodes(user.id).catch(() => []) : [];
    await logActivity(supabase, user.id, { category: "security", action: "Two-factor login turned on" });
    refreshAll();
    return ok({ codes });
  } catch (e) {
    return fail(e);
  }
}

/** Turning it off needs a current code, so an unlocked device alone can't do it. */
export async function disableMfa(code: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const value = codeSchema.parse(code);
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) throw new Error(listError.message);
    const factor = factors.totp[0];
    if (!factor) throw new Error("Two-factor login is not on.");
    const verified = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: value });
    if (verified.error) throw new Error("That code didn't work. Check your app and try again.");
    const removed = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (removed.error) throw new Error(removed.error.message);
    const { data: me } = await supabase.auth.getUser();
    if (me.user) {
      await forgetRecovery(me.user.id);
      await logActivity(supabase, me.user.id, { category: "security", action: "Two-factor login turned off" });
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** The login step after the password. */
export async function verifyMfaLogin(code: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const value = codeSchema.parse(code);
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) throw new Error(listError.message);
    const factor = factors.totp[0];
    if (!factor) throw new Error("No authenticator is set up for this account.");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: value });
    if (error) throw new Error("That code didn't work. Codes change every 30 seconds, so try the new one.");
    await adoptCookieLocale(supabase, user.id);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** "8 of 10 codes left": counts only, never the codes. */
export async function getRecoveryStatus(): Promise<ActionResult<RecoveryStatus>> {
  try {
    const { user } = await requireUser();
    return ok(await recoveryStatus(user.id));
  } catch (e) {
    return fail(e);
  }
}

/** New codes need a current authenticator code; every old code stops working. */
export async function regenerateRecoveryCodes(code: string): Promise<ActionResult<{ codes: string[] }>> {
  try {
    const { supabase, user } = await requireUser();
    if (!recoveryAvailable()) throw new Error("Recovery codes need SUPABASE_SERVICE_ROLE_KEY on the server.");
    const value = codeSchema.parse(code);
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp[0];
    if (!factor) throw new Error("Two-factor login is not on.");
    const verified = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: value });
    if (verified.error) throw new Error("That code didn't work. Check your app and try again.");
    // Set up before recovery codes existed: the server has no copy of the key, so a code couldn't sign in.
    if (!(await hasAuthenticatorKey(user.id))) throw new Error("This authenticator was set up before recovery codes existed. Turn two-factor login off and on again to get codes.");
    const codes = await issueRecoveryCodes(user.id);
    await logActivity(supabase, user.id, { category: "security", action: "Recovery codes regenerated" });
    return ok({ codes });
  } catch (e) {
    return fail(e);
  }
}

/** The login step with a recovery code instead of the app's code. Each code works once. */
export async function verifyRecoveryLogin(input: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    if (!looksLikeRecoveryCode(input)) throw new Error("A recovery code has 12 letters and digits, like K7QX-M2PA-9RTD.");
    const found = await spendRecoveryCode(user.id, input);
    if (!found) throw new Error("That recovery code isn't valid or was already used.");
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp.find((f) => f.id === found.factorId) ?? factors?.totp[0];
    if (!factor) throw new Error("No authenticator is set up for this account.");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(found.secret) });
    if (error) {
      await unspendRecoveryCode(user.id, input);
      throw new Error("Sign-in couldn't finish with that code. Wait 30 seconds and try it again.");
    }
    const left = (await recoveryStatus(user.id)).left;
    await logActivity(supabase, user.id, { category: "sign_in", action: "Signed in with a recovery code", detail: `${left} codes left` });
    await adoptCookieLocale(supabase, user.id);
    return ok();
  } catch (e) {
    return fail(e);
  }
}
