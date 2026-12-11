"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, Minus, MoveRight, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import type { DiffRow, ProposalView } from "@/lib/ai/proposals/types";
import { UNDO_WINDOW_MS } from "@/lib/ai/proposals/types";

const CHANGE_ICON: Record<DiffRow["change"], typeof Plus> = { add: Plus, update: ArrowRight, move: MoveRight, remove: Minus };

async function act(id: string, action: "apply" | "undo" | "discard" | "edited", selected?: number[]) {
  const res = await fetch(`/api/ai/proposals/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, selected }) });
  return (await res.json()) as { ok: boolean; error?: string; view?: ProposalView };
}

/** A proposed change: readable diff, warnings, and Apply / Edit / Discard. Nothing is written before Apply. */
export function ActionCard({ proposal, onChange }: { proposal: ProposalView; onChange: (p: ProposalView) => void }) {
  const tx = useTranslations();
  const router = useRouter();
  const ws = useWorkspace();
  const [checked, setChecked] = useState<boolean[]>(() => proposal.rows.map(() => true));
  const [busy, setBusy] = useState<string | null>(null);
  const [expired, setExpired] = useState(proposal.status === "expired");
  const [now, setNow] = useState(() => Date.now());

  const undoLeft = proposal.status === "applied" && proposal.appliedAt ? Math.max(0, UNDO_WINDOW_MS - (now - Date.parse(proposal.appliedAt))) : 0;
  useEffect(() => {
    if (!undoLeft) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [undoLeft]);

  const run = async (action: "apply" | "undo" | "discard" | "edited") => {
    setBusy(action);
    try {
      const selected = action === "apply" && proposal.rows.length > 1 ? checked.flatMap((c, i) => (c ? [i] : [])) : undefined;
      const r = await act(proposal.id, action, selected);
      if (r.view) onChange(r.view);
      if (!r.ok) {
        if (r.view?.status === "expired") setExpired(true);
        else toast.error(r.error ?? tx("common.failed"));
        return false;
      }
      if (action === "apply" || action === "undo") {
        setNow(Date.now());
        router.refresh();
      }
      return true;
    } finally {
      setBusy(null);
    }
  };

  const edit = async () => {
    const e = proposal.edit;
    if (!e) return;
    if (e.kind === "itinerary") router.push(`/itinerary?country=${e.tripCountryId}${e.dayId ? `&day=${e.dayId}` : ""}`);
    else if (e.kind === "places") router.push(`/cities/${e.cityId}`);
    else if (e.kind === "packing") router.push("/packing");
    else if (e.kind === "expense") ws.openQuickAdd({ kind: "expense", tripCountryId: e.tripCountryId ?? undefined, preset: { ...e.preset, category: e.preset.category as never } });
    else if (e.kind === "booking") ws.openQuickAdd({ kind: "booking", draft: e.draft });
    else if (e.kind === "memory") ws.openQuickAdd({ kind: "memory", tripCountryId: e.draft.tripCountryId ?? undefined, cityId: e.draft.cityId ?? undefined, draft: { tripId: e.draft.tripId ?? undefined, date: e.draft.date ?? undefined, title: e.draft.title ?? undefined, body: e.draft.body } });
    else if (e.kind === "trip") ws.openQuickAdd({ kind: "trip", draft: e.draft });
    await run("edited");
  };

  const status = expired ? "expired" : proposal.status;
  const pending = status === "pending";
  const multi = proposal.rows.length > 1 && proposal.applyable && pending;

  return (
    <div className={cn("my-2 overflow-hidden rounded-xl border bg-surface", pending ? "border-accent/50" : "border-border")} data-testid="ai-action-card">
      <div className="flex items-start justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <p className="text-sm font-semibold">{proposal.title}</p>
        <StatusBadge status={status} />
      </div>
      <ul className="flex flex-col divide-y divide-border/60 px-3.5">
        {proposal.rows.map((row, i) => {
          const Icon = CHANGE_ICON[row.change];
          return (
            <li key={i} className="flex items-start gap-2.5 py-2 text-[13px]">
              {multi ? (
                <Checkbox checked={checked[i]} onCheckedChange={(v) => setChecked((c) => c.map((x, j) => (j === i ? v === true : x)))} aria-label={tx("assistant.actionCard.include", { item: row.label })} className="mt-0.5" />
              ) : (
                <Icon className={cn("mt-0.5 size-3.5 shrink-0", row.change === "remove" ? "text-danger" : "text-accent")} />
              )}
              <div className="min-w-0 flex-1">
                <p className={cn("font-medium", row.change === "remove" && "line-through decoration-danger/60")}>{row.label}</p>
                {(row.before || row.after) && (
                  <p className="mt-0.5 text-muted">
                    {row.before && <span className={row.after ? "line-through" : ""}>{row.before}</span>}
                    {row.before && row.after && " → "}
                    {row.after && <span className="text-ink/80">{row.after}</span>}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {proposal.warnings.length > 0 && (
        <ul className="mx-3.5 mb-2 flex flex-col gap-1 rounded-lg bg-danger-soft px-2.5 py-2 text-xs">
          {proposal.warnings.map((w, i) => (
            <li key={i} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0 text-danger" /> {w}
            </li>
          ))}
        </ul>
      )}
      {status === "expired" && <p className="px-3.5 pb-2.5 text-xs font-medium text-danger">{tx("assistant.actionCard.dataChanged")}</p>}
      {status === "applied" && proposal.links.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3.5 pb-2.5">
          {proposal.links.slice(0, 8).map((l, i) => (
            <Link key={i} href={l.href} className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs hover:border-accent">
              {l.label}
            </Link>
          ))}
        </div>
      )}
      {(pending || undoLeft > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface-2/50 px-3.5 py-2">
          {pending && proposal.applyable && (
            <Button size="sm" onClick={() => void run("apply")} disabled={Boolean(busy) || (multi && !checked.some(Boolean))}>
              <Check /> {busy === "apply" ? tx("assistant.actionCard.applying") : tx("common.apply")}
            </Button>
          )}
          {pending && proposal.edit && (
            <Button size="sm" variant="secondary" onClick={() => void edit()} disabled={Boolean(busy)}>
              <Pencil /> {proposal.applyable ? tx("common.edit") : tx("assistant.actionCard.openToFinish")}
            </Button>
          )}
          {pending && (
            <Button size="sm" variant="ghost" onClick={() => void run("discard")} disabled={Boolean(busy)}>
              <X /> {tx("common.discard")}
            </Button>
          )}
          {undoLeft > 0 && (
            <Button size="sm" variant="secondary" onClick={() => void run("undo")} disabled={Boolean(busy)}>
              <RotateCcw /> {tr("assistant.actionCard.undoSeconds", { seconds: Math.ceil(undoLeft / 1000) })}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations();
  const map: Record<string, { label: string; cls: string }> = {
    pending: { label: t("assistant.actionCard.needsOk"), cls: "bg-accent-soft text-ink" },
    applied: { label: t("assistant.actionCard.applied"), cls: "bg-visited-soft text-visited" },
    discarded: { label: t("assistant.actionCard.discarded"), cls: "bg-surface-2 text-muted" },
    edited: { label: t("assistant.actionCard.openedInEditor"), cls: "bg-planned-soft text-planned" },
    expired: { label: t("assistant.actionCard.outOfDate"), cls: "bg-danger-soft text-danger" },
    undone: { label: t("assistant.actionCard.undone"), cls: "bg-surface-2 text-muted" },
  };
  const s = map[status] ?? map.pending!;
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", s.cls)}>{s.label}</span>;
}
