"use server";
import { z } from "zod";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { VAULT_COOKIE } from "@/lib/vault";
import { deviceLabel } from "@/lib/user-agent";
import { logActivity } from "@/lib/server/activity";
import { fail, isMissingSchema, MIGRATION_028, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type SessionRow = { id: string; label: string; country: string | null; newDevice: boolean; createdAt: string; lastActiveAt: string; current: boolean };

/** Every signed-in session of this account: device, country (no address), when it started and was last used. */
export async function listSessions(): Promise<ActionResult<{ sessions: SessionRow[]; migrationNeeded: boolean }>> {
  try {
    const { supabase } = await requireUser();
    const res = await supabase.rpc("atlas_sessions");
    if (res.error && isMissingSchema(res.error)) return ok({ sessions: [], migrationNeeded: true });
    const rows = must(res);
    const meta = await supabase.from("session_meta").select("session_id, country, new_device");
    const byId = new Map((meta.data ?? []).map((m) => [m.session_id, m]));
    return ok({
      migrationNeeded: false,
      sessions: rows.map((r) => ({ id: r.id, label: deviceLabel(r.user_agent), country: byId.get(r.id)?.country ?? null, newDevice: byId.get(r.id)?.new_device ?? false, createdAt: r.created_at, lastActiveAt: r.last_active_at, current: r.current })),
    });
  } catch (e) {
    return fail(e);
  }
}

/** Ends one other session: its tokens stop working at once, in the database too. */
export async function endSession(id: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const res = await supabase.rpc("atlas_session_end", { p_id: z.uuid().parse(id) });
    if (isMissingSchema(res.error)) throw new Error(MIGRATION_028());
    must(res);
    await supabase.from("session_meta").delete().eq("session_id", id);
    await logActivity(supabase, user.id, { category: "security", action: "Signed out a device" });
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Signs out every other device and clears the PIN unlock, so it has to be entered again everywhere. */
export async function signOutOtherDevices(): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) throw new Error(error.message);
    await supabase.rpc("atlas_vault_lock");
    (await cookies()).delete(VAULT_COOKIE);
    await logActivity(supabase, user.id, { category: "security", action: "Signed out of all other devices" });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
