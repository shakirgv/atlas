"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { isPlanShare } from "@/lib/share";
import { isPackingShare } from "@/lib/packing-share";
import { logActivity } from "@/lib/server/activity";
import { fail, isMissingSchema, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import { revokeEmergencyLink } from "@/actions/emergency";

export type ShareLinkType = "trip" | "itinerary" | "packing" | "memories" | "memory" | "recap" | "emergency";
export type ShareLinkStatus = "active" | "expired" | "revoked";

export type ShareLink = {
  id: string;
  source: "share" | "emergency";
  type: ShareLinkType;
  title: string;
  createdAt: string;
  expiresAt: string | null;
  views: number;
  lastViewedAt: string | null;
  status: ShareLinkStatus;
  /** Path of the public page (share links only: emergency links keep just a hash of their token). */
  path: string | null;
};

const statusOf = (revokedAt: string | null, expiresAt: string | null, now: number): ShareLinkStatus => (revokedAt ? "revoked" : expiresAt && new Date(expiresAt).getTime() <= now ? "expired" : "active");

/** Every link of every kind, active emergency links first, then newest first. */
export async function listAllShareLinks(): Promise<ActionResult<ShareLink[]>> {
  try {
    const { supabase } = await requireUser();
    const now = Date.now();
    const [shares, emergency] = await Promise.all([supabase.from("shares").select("*").order("created_at", { ascending: false }).limit(500), supabase.from("emergency_links").select("id, label, document_ids, expires_at, revoked_at, access_count, last_access_at, created_at").order("created_at", { ascending: false }).limit(100)]);
    const rows = must(shares);
    const ids = (kinds: string[]) => [...new Set(rows.filter((r) => kinds.includes(r.kind) && r.target_id).map((r) => r.target_id!))];
    const [trips, memories] = await Promise.all([ids(["trip", "memories"]).length ? supabase.from("trips").select("id, title").in("id", ids(["trip", "memories"])) : Promise.resolve({ data: [] as { id: string; title: string }[] }), ids(["memory"]).length ? supabase.from("memories").select("id, title").in("id", ids(["memory"])) : Promise.resolve({ data: [] as { id: string; title: string | null }[] })]);
    const tripTitle = new Map((trips.data ?? []).map((t) => [t.id, t.title]));
    const memoryTitle = new Map((memories.data ?? []).map((m) => [m.id, m.title]));
    const out: ShareLink[] = rows.map((s) => {
      const plan = isPlanShare(s.config);
      const packing = isPackingShare(s.config);
      const type: ShareLinkType = s.kind === "trip" ? (packing ? "packing" : plan ? "itinerary" : "trip") : (s.kind as ShareLinkType);
      const title =
        s.kind === "recap"
          ? `${s.year ?? "All-time"} recap`
          : s.kind === "memory"
            ? memoryTitle.get(s.target_id ?? "") || "Memory"
            : s.kind === "memories" && !s.target_id
              ? `${(s.config as { memory_ids?: string[] }).memory_ids?.length ?? 0} memories`
              : (tripTitle.get(s.target_id ?? "") ?? "Trip");
      return { id: s.id, source: "share", type, title, createdAt: s.created_at, expiresAt: s.expires_at, views: s.view_count, lastViewedAt: s.last_viewed_at, status: statusOf(s.revoked_at, s.expires_at, now), path: `/${plan ? "share" : "s"}/${s.token}` };
    });
    if (!isMissingSchema(emergency.error))
      for (const l of emergency.data ?? [])
        out.push({ id: l.id, source: "emergency", type: "emergency", title: l.label || `${l.document_ids.length} ${l.document_ids.length === 1 ? "document" : "documents"}`, createdAt: l.created_at, expiresAt: l.expires_at, views: l.access_count, lastViewedAt: l.last_access_at, status: statusOf(l.revoked_at, l.expires_at, now), path: null });
    const rank = (l: ShareLink) => (l.type === "emergency" && l.status === "active" ? 0 : l.status === "active" ? 1 : 2);
    out.sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
    return ok(out);
  } catch (e) {
    return fail(e);
  }
}

const DAY = 86_400_000;

/**
 * A later expiry. Share links: 7, 30 or 90 days from now, or never. Emergency links can't last beyond
 * 7 days from when they were made, so they go to that limit at most.
 */
export async function extendShareLink(id: string, source: "share" | "emergency", days: 7 | 30 | 90 | null): Promise<ActionResult<{ expiresAt: string | null }>> {
  try {
    const { supabase, user } = await requireUser();
    const lid = z.uuid().parse(id);
    if (source === "emergency") {
      const link = must(await supabase.from("emergency_links").select("created_at, revoked_at").eq("id", lid).single());
      if (link.revoked_at) throw new Error(tr("errors.server.shareAdmin.aRevokedLinkCanT"));
      const max = new Date(new Date(link.created_at).getTime() + 7 * DAY);
      const want = new Date(Date.now() + (days ?? 7) * DAY);
      const at = (want < max ? want : max).toISOString();
      if (new Date(at).getTime() <= Date.now()) throw new Error(tr("errors.server.shareAdmin.emergencyLinksLastAtMost"));
      must(await supabase.from("emergency_links").update({ expires_at: at }).eq("id", lid));
      await logActivity(supabase, user.id, { category: "share", action: "Emergency link extended", detail: `Until ${at.slice(0, 10)}` });
      refreshAll();
      return ok({ expiresAt: at });
    }
    const valid = z.union([z.literal(7), z.literal(30), z.literal(90), z.null()]).parse(days);
    const row = must(await supabase.from("shares").select("revoked_at").eq("id", lid).single());
    if (row.revoked_at) throw new Error(tr("errors.server.shareAdmin.aRevokedLinkCanT"));
    const at = valid === null ? null : new Date(Date.now() + valid * DAY).toISOString();
    must(await supabase.from("shares").update({ expires_at: at }).eq("id", lid));
    await logActivity(supabase, user.id, { category: "share", action: "Share link extended", detail: at ? `Until ${at.slice(0, 10)}` : "Never expires" });
    refreshAll();
    return ok({ expiresAt: at });
  } catch (e) {
    return fail(e);
  }
}

export async function revokeShareLink(id: string, source: "share" | "emergency"): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const lid = z.uuid().parse(id);
    if (source === "emergency") {
      const r = await revokeEmergencyLink(lid);
      if (!r.ok) throw new Error(r.error);
    } else must(await supabase.from("shares").update({ revoked_at: new Date().toISOString() }).eq("id", lid).is("revoked_at", null));
    await logActivity(supabase, user.id, { category: "share", action: source === "emergency" ? "Emergency link revoked" : "Share link revoked" });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Stops every active link at once, emergency links included. */
export async function revokeAllShareLinks(): Promise<ActionResult<{ count: number }>> {
  try {
    const { supabase, user } = await requireUser();
    const now = new Date().toISOString();
    const shares = must(await supabase.from("shares").update({ revoked_at: now }).is("revoked_at", null).select("id"));
    const em = await supabase.from("emergency_links").select("id").is("revoked_at", null);
    for (const l of em.data ?? []) await revokeEmergencyLink(l.id);
    const count = shares.length + (em.data?.length ?? 0);
    await logActivity(supabase, user.id, { category: "share", action: "All share links revoked", detail: `${count} links` });
    refreshAll();
    return ok({ count });
  } catch (e) {
    return fail(e);
  }
}
