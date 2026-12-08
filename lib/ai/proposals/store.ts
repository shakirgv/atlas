import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Json } from "@/lib/database.types";
import { applyOps, canUndo, selectedOps } from "./engine";
import { serverExecutor } from "./executor";
import { computeVersion } from "./version";
import type { ExecOp, ProposalDraft, ProposalPayload, ProposalStatus, ProposalView } from "./types";
import { UNDO_WINDOW_MS } from "./types";

type Row = { id: string; kind: string; title: string; payload: Json; status: string; result: Json | null; applied_at: string | null; base_version: string; applied_version: string | null };
type Result = { applied?: boolean; links?: { label: string; href: string }[]; undo?: ExecOp[]; selected?: number[] | null; error?: string };

export function toView(r: Row): ProposalView {
  const p = r.payload as unknown as ProposalPayload;
  const res = (r.result ?? {}) as Result;
  return {
    id: r.id,
    kind: r.kind as ProposalView["kind"],
    title: r.title,
    status: r.status as ProposalStatus,
    rows: p.rows.map(({ ops: _o, ...row }) => row),
    warnings: p.warnings,
    edit: p.edit ?? null,
    applyable: p.rows.some((row) => row.ops.length > 0),
    appliedAt: r.applied_at,
    links: res.links ?? [],
  };
}

export async function createProposal(db: ServerSupabase, conversationId: string, toolUseId: string, draft: ProposalDraft) {
  const base_version = await computeVersion(db, draft.payload.versionKeys);
  const { data, error } = await db
    .from("ai_proposals")
    .insert({ conversation_id: conversationId, tool_use_id: toolUseId, kind: draft.kind, title: draft.title, payload: draft.payload as unknown as Json, base_version })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toView(data);
}

async function load(db: ServerSupabase, id: string) {
  const { data, error } = await db.from("ai_proposals").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Proposal not found.");
  return data;
}

export const DATA_CHANGED = "Data changed: ask AI to refresh.";

export async function applyProposal(db: ServerSupabase, id: string, selected?: number[] | null) {
  const row = await load(db, id);
  if (row.status !== "pending") throw new Error(`This proposal is already ${row.status}.`);
  const payload = row.payload as unknown as ProposalPayload;
  const current = await computeVersion(db, payload.versionKeys);
  if (current !== row.base_version) {
    await db.from("ai_proposals").update({ status: "expired", notified: false }).eq("id", id);
    return { ok: false as const, error: DATA_CHANGED, view: toView({ ...row, status: "expired" }) };
  }
  const ops = selectedOps(payload.rows, selected);
  if (!ops.length) return { ok: false as const, error: "Tick at least one change.", view: toView(row) };
  const outcome = await applyOps(ops, serverExecutor(db));
  if (!outcome.ok) {
    const error = outcome.rolledBack ? `${outcome.error} Nothing was changed.` : `${outcome.error} Some changes could not be rolled back; check the items.`;
    return { ok: false as const, error, view: toView(row) };
  }
  const result: Result = { applied: true, links: outcome.links, undo: outcome.undo, selected: selected ?? null };
  const appliedVersion = await computeVersion(db, payload.versionKeys);
  const { data } = await db
    .from("ai_proposals")
    .update({ status: "applied", applied_at: new Date().toISOString(), applied_version: appliedVersion, result: result as unknown as Json, notified: false })
    .eq("id", id)
    .select("*")
    .single();
  return { ok: true as const, view: toView(data ?? row) };
}

export async function undoProposal(db: ServerSupabase, id: string) {
  const row = await load(db, id);
  const payload = row.payload as unknown as ProposalPayload;
  const current = await computeVersion(db, payload.versionKeys);
  const check = canUndo({ status: row.status, appliedAt: row.applied_at, appliedVersion: row.applied_version }, current, Date.now(), UNDO_WINDOW_MS + 5_000);
  if (!check.ok) return { ok: false as const, error: check.reason, view: toView(row) };
  const undo = ((row.result ?? {}) as Result).undo ?? [];
  const outcome = await applyOps(undo, serverExecutor(db));
  if (!outcome.ok) return { ok: false as const, error: `Undo failed: ${outcome.error}`, view: toView(row) };
  const { data } = await db.from("ai_proposals").update({ status: "undone", notified: false }).eq("id", id).select("*").single();
  return { ok: true as const, view: toView(data ?? row) };
}

export async function markProposal(db: ServerSupabase, id: string, status: "discarded" | "edited") {
  const row = await load(db, id);
  if (row.status !== "pending") return { ok: false as const, error: `This proposal is already ${row.status}.`, view: toView(row) };
  const { data } = await db.from("ai_proposals").update({ status, notified: false }).eq("id", id).select("*").single();
  return { ok: true as const, view: toView(data ?? row) };
}

/** Status changes the model hasn't been told about yet; marks them told. */
export async function takeProposalUpdates(db: ServerSupabase, conversationId: string) {
  const { data } = await db.from("ai_proposals").select("id, title, status, result").eq("conversation_id", conversationId).eq("notified", false).neq("status", "pending");
  if (!data?.length) return null;
  await db.from("ai_proposals").update({ notified: true }).in("id", data.map((d) => d.id));
  return data
    .map((d) => {
      const sel = ((d.result ?? {}) as Result).selected;
      return `- Proposal ${d.id} “${d.title}”: ${d.status}${d.status === "applied" && sel?.length ? ` (only rows ${sel.map((n) => n + 1).join(", ")})` : ""}${d.status === "edited" ? " (the owner opened it in the editor and may have changed it before saving)" : ""}.`;
    })
    .join("\n");
}
