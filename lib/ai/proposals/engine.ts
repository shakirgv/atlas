/**
 * Applying and undoing proposals, independent of the database so it can be tested.
 *
 * Supabase's REST API has no multi-statement transactions, so "all or nothing" is done by
 * compensation: every step returns its inverse, and when a later step fails the inverses
 * of the steps already done run in reverse order.
 */
import type { ExecOp } from "./types";

export type Executor = (op: ExecOp) => Promise<{ inverse: ExecOp[]; created?: { label: string; href: string }[] }>;

export type ApplyOutcome =
  | { ok: true; undo: ExecOp[]; links: { label: string; href: string }[] }
  | { ok: false; error: string; rolledBack: boolean };

export async function applyOps(ops: ExecOp[], exec: Executor): Promise<ApplyOutcome> {
  const undo: ExecOp[] = [];
  const links: { label: string; href: string }[] = [];
  for (const op of ops) {
    try {
      const r = await exec(op);
      // Inverses run newest first.
      undo.unshift(...[...r.inverse].reverse());
      links.push(...(r.created ?? []));
    } catch (e) {
      const error = e instanceof Error ? e.message : "A step failed";
      const rolledBack = await runAll(undo, exec);
      return { ok: false, error, rolledBack };
    }
  }
  return { ok: true, undo, links };
}

async function runAll(ops: ExecOp[], exec: Executor) {
  let ok = true;
  for (const op of ops) {
    try {
      await exec(op);
    } catch {
      ok = false;
    }
  }
  return ok;
}

/** Undo only within the window and only while nothing changed since the apply. */
export function canUndo(p: { status: string; appliedAt: string | null; appliedVersion: string | null }, currentVersion: string, now = Date.now(), windowMs = 30_000): { ok: true } | { ok: false; reason: string } {
  if (p.status !== "applied" || !p.appliedAt) return { ok: false, reason: "Nothing to undo." };
  if (now - Date.parse(p.appliedAt) > windowMs) return { ok: false, reason: "Undo is only available for 30 seconds." };
  if (p.appliedVersion !== currentVersion) return { ok: false, reason: "The data changed since, so this can't be undone automatically." };
  return { ok: true };
}

/** Rows the user kept ticked (all when none given). */
export function selectedOps(rows: { ops: ExecOp[] }[], selected?: number[] | null): ExecOp[] {
  const keep = selected && selected.length ? new Set(selected) : null;
  return rows.flatMap((r, i) => (!keep || keep.has(i) ? r.ops : []));
}
