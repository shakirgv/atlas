"use server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { readPrefs } from "@/lib/prefs";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/server/activity";
import { isPlanShare, shareConfigSchema, SHARE_EXPIRY_OPTIONS } from "@/lib/share";
import { isPackingShare, packingShareConfigSchema } from "@/lib/packing-share";
import { signPhotoPaths } from "@/lib/storage";
import { isSharingEnabled } from "@/lib/supabase/admin";
import { SHARE_KINDS, type ActionResult, type Share } from "@/lib/types";
import { fail, MIGRATION_025, must, ok, refreshAll } from "@/actions/_util";

const createSchema = z.object({
  kind: z.enum(SHARE_KINDS),
  target_id: z.uuid().nullable(),
  year: z.number().int().min(1900).max(2200).nullable(),
  /** Null means the link never expires. */
  expires_in_days: z.union([...SHARE_EXPIRY_OPTIONS.map((d) => z.literal(d)), z.null()] as [z.ZodLiteral<7>, z.ZodLiteral<30>, z.ZodLiteral<90>, z.ZodNull]),
  config: shareConfigSchema,
});
export type CreateShareInput = z.input<typeof createSchema>;

export async function createShare(input: CreateShareInput): Promise<ActionResult<{ token: string }>> {
  try {
    if (!isSharingEnabled()) throw new Error("Sharing needs a server key. See the README.");
    const { supabase, user } = await requireUser();
    const d = createSchema.parse(input);
    // Row level security only finds my own rows, so this proves the target is mine.
    if (d.kind === "memory") {
      const m = must(await supabase.from("memories").select("*").eq("id", d.target_id ?? "").single());
      if (m.is_private) throw new Error("This memory is private. Turn Private off to share it.");
      if (m.is_draft) throw new Error("This memory is a draft. Publish it to share it.");
    }
    if (d.kind === "trip" || (d.kind === "memories" && d.target_id)) {
      const t = must(await supabase.from("trips").select("id, is_sample").eq("id", d.target_id ?? "").single());
      if (t.is_sample) throw new Error("Sample trips can't be shared. They're only there to explore Atlas.");
    }
    if (d.kind === "memories" && !d.target_id) {
      const ids = d.config.memory_ids;
      if (!ids.length) throw new Error("Nothing to share.");
      const found = must(await supabase.from("memories").select("id").in("id", ids));
      if (found.length !== new Set(ids).size) throw new Error("Some of these memories are no longer there.");
    }
    if (d.kind !== "recap" && d.kind !== "memories" && !d.target_id) throw new Error("Nothing to share.");
    if (d.kind === "recap" && !d.year) throw new Error("Nothing to share.");
    if (d.kind !== "recap") d.config.include_money = false;
    if (d.kind === "recap" && d.config.include_money) {
      // Spending is shared only while Settings → Year recap includes it.
      const row = (await supabase.from("settings").select("*").maybeSingle()).data as { prefs?: unknown } | null;
      if (!readPrefs(row?.prefs).recap.includeMoney) throw new Error("Turn on “Include money” in Settings → Year recap first.");
    }
    const token = randomBytes(32).toString("base64url");
    const inserted = await supabase.from("shares").insert({
        user_id: user.id,
        kind: d.kind,
        target_id: d.kind === "recap" ? null : d.target_id,
        year: d.kind === "recap" ? d.year : null,
        token,
        expires_at: d.expires_in_days ? new Date(Date.now() + d.expires_in_days * 86400000).toISOString() : null,
        config: d.config,
      });
    // Before migration 025 the database refuses the new "memories" kind.
    if (inserted.error && d.kind === "memories") throw new Error(MIGRATION_025);
    must(inserted);
    await logActivity(supabase, user.id, { category: "share", action: "Created a share link", detail: d.kind === "recap" ? `Recap ${d.year ?? ""}`.trim() : d.kind });
    refreshAll();
    return ok({ token });
  } catch (e) {
    return fail(e);
  }
}

export type ShareRow = Share & { label: string };

/** My links that still work, newest first, with something to call them by. */
export async function listShares(filter?: { kind: Share["kind"]; targetId: string | null; year: number | null }): Promise<ActionResult<ShareRow[]>> {
  try {
    const { supabase } = await requireUser();
    let query = supabase.from("shares").select("*").is("revoked_at", null).order("created_at", { ascending: false });
    if (filter) {
      query = query.eq("kind", filter.kind);
      if (filter.kind === "recap") query = filter.year === null ? query.is("year", null) : query.eq("year", filter.year);
      else if (filter.targetId) query = query.eq("target_id", filter.targetId);
      else query = query.is("target_id", null);
    }
    // A trip's story dialog leaves the plan link to its own dialog; Settings lists both.
    const rows = must(await query).filter((s) => (!s.expires_at || new Date(s.expires_at) > new Date()) && !(filter && isPlanShare(s.config)));
    const ids = (kind: string) => rows.filter((r) => r.kind === kind && r.target_id).map((r) => r.target_id!);
    const [memories, trips] = await Promise.all([ids("memory").length ? supabase.from("memories").select("id, title, date").in("id", ids("memory")) : Promise.resolve({ data: [] }), [...ids("trip"), ...ids("memories")].length ? supabase.from("trips").select("id, title").in("id", [...ids("trip"), ...ids("memories")]) : Promise.resolve({ data: [] })]);
    return ok(
      rows.map((s) => ({
        ...s,
        label:
          s.kind === "recap"
            ? `${s.year ?? "All-time"} recap`
            : s.kind === "memories"
              ? s.target_id
                ? `${((trips.data ?? []) as { id: string; title: string }[]).find((t) => t.id === s.target_id)?.title ?? "Trip"} (all memories)`
                : `${(s.config as { memory_ids?: string[] }).memory_ids?.length ?? 0} memories`
            : s.kind === "trip"
              ? `${((trips.data ?? []) as { id: string; title: string }[]).find((t) => t.id === s.target_id)?.title ?? "Trip"}${isPackingShare(s.config) ? " (packing list)" : isPlanShare(s.config) ? " (plan link)" : ""}`
              : ((memories.data ?? []) as { id: string; title: string | null; date: string }[]).find((m) => m.id === s.target_id)?.title || "Memory",
      })),
    );
  } catch (e) {
    return fail(e);
  }
}

/** Stops the link at once. The row stays, marked revoked, and the public route answers 404. */
export async function revokeShare(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("shares").update({ revoked_at: new Date().toISOString() }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

type Db = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** The trip's live plan links (or, with `packing`, its packing list links). Row level security keeps this to my own rows. */
async function planShares(supabase: Db, tripId: string, packing = false) {
  const rows = must(await supabase.from("shares").select("id, token, config").eq("kind", "trip").eq("target_id", tripId).is("revoked_at", null).order("created_at", { ascending: false }));
  return rows.filter((s) => isPlanShare(s.config) && isPackingShare(s.config) === packing);
}

export async function getPlanLink(tripId: string): Promise<ActionResult<{ token: string | null }>> {
  try {
    const { supabase } = await requireUser();
    return ok({ token: (await planShares(supabase, z.uuid().parse(tripId)))[0]?.token ?? null });
  } catch (e) {
    return fail(e);
  }
}

/** "on" gives the current link or makes one, "off" stops every plan link, "new" replaces it. */
export async function setPlanLink(tripId: string, mode: "on" | "off" | "new"): Promise<ActionResult<{ token: string | null }>> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripId);
    const want = z.enum(["on", "off", "new"]).parse(mode);
    const live = await planShares(supabase, id);
    if (want === "on" && live[0]) return ok({ token: live[0].token });
    if (want !== "on" && live.length) must(await supabase.from("shares").update({ revoked_at: new Date().toISOString() }).in("id", live.map((s) => s.id)));
    if (want === "off") {
      refreshAll();
      return ok({ token: null });
    }
    if (!isSharingEnabled()) throw new Error("Sharing needs a server key. See the README.");
    // Proves the trip is mine before a link to it exists. Sample trips are never shared.
    if (must(await supabase.from("trips").select("id, is_sample").eq("id", id).single()).is_sample) throw new Error("Sample trips can't be shared. They're only there to explore Atlas.");
    const token = randomBytes(32).toString("base64url");
    must(await supabase.from("shares").insert({ user_id: user.id, kind: "trip", target_id: id, year: null, token, expires_at: null, config: { ...shareConfigSchema.parse({ preview_image: false }), plan: true } }));
    await logActivity(supabase, user.id, { category: "share", action: want === "new" ? "Made a new trip plan link" : "Turned on a trip plan link", detail: null });
    refreshAll();
    return ok({ token });
  } catch (e) {
    return fail(e);
  }
}

/**
 * The read-only packing list link: "on" gives the current link (saving new options) or makes one, "off"
 * stops it, "new" replaces it with a fresh token.
 */
export async function setPackingLink(tripId: string, mode: "on" | "off" | "new", options?: z.input<typeof packingShareConfigSchema>): Promise<ActionResult<{ token: string | null }>> {
  try {
    const { supabase, user } = await requireUser();
    const id = z.uuid().parse(tripId);
    const want = z.enum(["on", "off", "new"]).parse(mode);
    const opts = packingShareConfigSchema.parse(options ?? {});
    const config = { ...shareConfigSchema.parse({ preview_image: false }), plan: true, packing: true, ...opts };
    const live = await planShares(supabase, id, true);
    if (want === "on" && live[0]) {
      must(await supabase.from("shares").update({ config }).eq("id", live[0].id));
      refreshAll();
      return ok({ token: live[0].token });
    }
    if (live.length) must(await supabase.from("shares").update({ revoked_at: new Date().toISOString() }).in("id", live.map((s) => s.id)));
    if (want === "off") {
      refreshAll();
      return ok({ token: null });
    }
    if (!isSharingEnabled()) throw new Error("Sharing needs a server key. See the README.");
    must(await supabase.from("trips").select("id").eq("id", id).single());
    const token = randomBytes(32).toString("base64url");
    must(await supabase.from("shares").insert({ user_id: user.id, kind: "trip", target_id: id, year: null, token, expires_at: null, config }));
    refreshAll();
    return ok({ token });
  } catch (e) {
    return fail(e);
  }
}

export type SharePhotoOption = { id: string; thumb: string | null };

/** The photos a memory or trip link would show, for the per-photo checkboxes. */
export async function listSharePhotos(kind: "memory" | "trip" | "memories", targetId: string | null, chosen?: string[]): Promise<ActionResult<SharePhotoOption[]>> {
  try {
    const { supabase } = await requireUser();
    const id = targetId ? z.uuid().parse(targetId) : null;
    let memoryIds = id ? [id] : z.array(z.uuid()).max(500).parse(chosen ?? []);
    // Private memories are never shared, so their photos aren't offered either.
    if (kind === "trip" || (kind === "memories" && id)) memoryIds = (must(await supabase.from("memories").select("*").eq("trip_id", id!)) as { id: string; is_private?: boolean; is_draft?: boolean }[]).filter((m) => !m.is_private && !m.is_draft).map((m) => m.id);
    if (!memoryIds.length) return ok([]);
    const photos = must(await supabase.from("photos").select("id, path, thumb_path").eq("entity_type", "memory").in("entity_id", memoryIds).order("order_index"));
    const urls = await signPhotoPaths(supabase, photos.map((p) => p.thumb_path ?? p.path));
    return ok(photos.map((p) => ({ id: p.id, thumb: urls[p.thumb_path ?? p.path] ?? null })));
  } catch (e) {
    return fail(e);
  }
}
