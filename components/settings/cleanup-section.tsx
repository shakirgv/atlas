"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyCheck, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { deleteDuplicate, dismissDuplicate, findDuplicates, mergeDuplicate, type DupItem, type DupPair } from "@/actions/duplicates";
import type { DupKind } from "@/lib/duplicates";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Collapsible, EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

const KIND_LABEL: Record<DupKind, true> = { trip: true, country: true, city: true, place: true, booking: true, expense: true };
/** "Trips (3)", "Compare trips": the kind's plural label in the interface language. */
const kindGroup = (k: DupKind, count: number) => tr("settings.cleanupSection.kindGroup", { kind: k, count });
const WHAT_MOVES: Record<DupKind, string> = {
  trip: "its countries, cities, places, expenses, memories, bookings, documents and packing",
  country: "its cities, days, expenses, memories, bookings and documents",
  city: "its places, days, expenses, memories and bookings",
  place: "its stops, memories, bookings and photos",
  booking: "its linked expenses, stops, packing items and documents",
  expense: "its receipts and cash entries",
};
const UNDO_MS = 30_000;

type Plan = { op: "merge"; pair: DupPair; keep: DupItem; drop: DupItem } | { op: "delete"; pair: DupPair; drop: DupItem };
const pairId = (p: DupPair) => `${p.kind}:${p.a.id}:${p.b.id}`;

/**
 * Settings → Data cleanup. Merge and Delete wait 30 seconds before anything changes, so Undo simply
 * cancels; leaving the page commits what's waiting. "Not a duplicate" hides the pair for good.
 */
export function CleanupSection() {
  const t = useTranslations();
  const router = useRouter();
  const [pairs, setPairs] = useState<DupPair[] | null>(null);
  const [migration, setMigration] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [compare, setCompare] = useState<DupPair | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const waiting = useRef(new Map<string, { run: () => Promise<void>; timer: ReturnType<typeof setTimeout> }>());

  const load = useCallback(() => {
    void findDuplicates().then((r) => {
      if (!r.ok) return setError(r.error);
      setError(null);
      setPairs(r.data.pairs);
      setMigration(r.data.migrationNeeded);
      setHidden(new Set());
    });
  }, []);
  useEffect(load, [load]);

  // Leaving the page or the app commits whatever is still waiting.
  useEffect(() => {
    const map = waiting.current;
    const flush = () => {
      for (const [id, w] of map) {
        clearTimeout(w.timer);
        void w.run();
        map.delete(id);
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const later = (p: DupPair, label: string, run: () => Promise<{ ok: boolean; error?: string }>) => {
    const id = pairId(p);
    setHidden((h) => new Set(h).add(id));
    const exec = async () => {
      waiting.current.delete(id);
      const r = await run();
      if (!r.ok) {
        toast.error(r.error ?? t("settings.cleanupSection.didntWork"));
        setHidden((h) => {
          const n = new Set(h);
          n.delete(id);
          return n;
        });
      } else router.refresh();
    };
    waiting.current.set(id, { run: exec, timer: setTimeout(() => void exec(), UNDO_MS) });
    toast.success(label, {
      duration: UNDO_MS,
      description: t("settings.cleanup.appliedIn30"),
      action: {
        label: t("settings.ui.undo"),
        onClick: () => {
          const w = waiting.current.get(id);
          if (w) clearTimeout(w.timer);
          waiting.current.delete(id);
          setHidden((h) => {
            const n = new Set(h);
            n.delete(id);
            return n;
          });
        },
      },
    });
  };

  const notDuplicate = async (p: DupPair) => {
    const id = pairId(p);
    setHidden((h) => new Set(h).add(id));
    const r = await dismissDuplicate(p.kind, p.a.id, p.b.id);
    if (!r.ok) {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      });
      return void toast.error(r.error);
    }
    toast.success(t("settings.cleanup.markedNot"), {
      action: {
        label: t("settings.ui.undo"),
        onClick: () =>
          void dismissDuplicate(p.kind, p.a.id, p.b.id, true).then(() =>
            setHidden((h) => {
              const n = new Set(h);
              n.delete(id);
              return n;
            }),
          ),
      },
    });
  };

  const commitPlan = () => {
    if (!plan) return;
    const p = plan;
    setPlan(null);
    setCompare(null);
    if (p.op === "merge") later(p.pair, t("settings.cleanupSection.mergingInto", { name: p.keep.label }), () => mergeDuplicate(p.pair.kind, p.keep.id, p.drop.id));
    else later(p.pair, t("settings.cleanupSection.deleting", { name: p.drop.label }), () => deleteDuplicate(p.pair.kind, p.drop.id));
  };

  const visible = pairs?.filter((p) => !hidden.has(pairId(p))) ?? [];
  const kinds = (Object.keys(KIND_LABEL) as DupKind[]).filter((k) => visible.some((p) => p.kind === k));

  const PairRow = ({ p }: { p: DupPair }) => (
    <li className="flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="truncate font-medium">
          {t.rich("settings.cleanupSection.pair", { a: p.a.label, b: p.b.label, muted: (c) => <span className="text-muted">{c}</span> })}
        </div>
        <div className="truncate text-xs text-muted">{p.a.detail}</div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1">
        <Button size="sm" variant="secondary" onClick={() => setCompare(p)}>
          {t("settings.cleanup.compare")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void notDuplicate(p)}>
          {t("settings.cleanup.notDuplicate")}
        </Button>
      </div>
    </li>
  );

  return (
    <SettingsSection id="cleanup" icon={CopyCheck} title={t("settings.cleanup.title")} description={t("settings.cleanup.description")} status={pairs ? <StatusChip tone={visible.length ? "warn" : "ok"}>{visible.length ? t("settings.cleanup.toReview", { count: visible.length }) : t("settings.cleanup.noDuplicates")}</StatusChip> : null}>
      {error ? (
        <EmptyState>{error}</EmptyState>
      ) : !pairs ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : (
        <>
          {migration ? <EmptyState>{t("settings.cleanup.migration")}</EmptyState> : null}
          <SettingRow full label={t("settings.cleanup.possible")} hint={t("settings.cleanup.possibleHint")}>
            {visible.length ? (
              <div className="flex flex-col gap-2">
                {kinds.map((k) => {
                  const list = visible.filter((p) => p.kind === k);
                  return (
                    <Collapsible key={k} id={`dups-${k}`} defaultOpen={list.length <= 5} title={kindGroup(k, list.length)}>
                      <ul className="divide-y divide-border rounded-lg border border-border">
                        {list.map((p) => (
                          <PairRow key={pairId(p)} p={p} />
                        ))}
                      </ul>
                    </Collapsible>
                  );
                })}
              </div>
            ) : (
              <EmptyState>{t("settings.cleanup.nothing")}</EmptyState>
            )}
          </SettingRow>
          <SettingRow label={t("settings.cleanup.checkAgain")}>
            <Button size="sm" variant="ghost" onClick={load}>
              <RefreshCw /> {t("common.refresh")}
            </Button>
          </SettingRow>
        </>
      )}

      {compare && !plan ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setCompare(null)}
          title={t("settings.cleanupSection.compareKind", { kind: compare.kind })}
          description={t("settings.cleanup.compareBody")}
          footer={
            <Button variant="secondary" onClick={() => setCompare(null)}>
              {t("common.close")}
            </Button>
          }
        >
          <div className="grid gap-3 pb-2 sm:grid-cols-2">
            {[compare.a, compare.b].map((item, i) => {
              const other = i === 0 ? compare.b : compare.a;
              return (
                <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
                  <Link href={item.href} className="font-medium hover:underline">
                    {item.label}
                  </Link>
                  <p className="text-xs text-muted">{item.detail}</p>
                  <div className="mt-auto flex flex-wrap gap-1">
                    <Button size="sm" onClick={() => setPlan({ op: "merge", pair: compare, keep: item, drop: other })}>
                      {t("settings.cleanup.keepMerge")}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => setPlan({ op: "delete", pair: compare, drop: item })}>
                      {t("settings.cleanup.deleteThis")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <Button size="sm" variant="ghost" onClick={() => (void notDuplicate(compare), setCompare(null))}>
            {t("settings.cleanup.notDuplicate")}
          </Button>
        </ResponsiveDialog>
      ) : null}

      {plan ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setPlan(null)}
          title={plan.op === "merge" ? t("settings.cleanup.mergeTitle") : t("settings.cleanup.deleteTitle", { name: plan.drop.label })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPlan(null)}>
                {t("common.back")}
              </Button>
              <Button variant={plan.op === "merge" ? "primary" : "danger"} onClick={commitPlan}>
                {plan.op === "merge" ? t("settings.cleanup.merge") : t("common.delete")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2 pb-2 text-sm">
            {plan.op === "merge" ? (
              <>
                <p>
                  <span className="font-medium">{t("settings.cleanup.stays")}</span> {plan.keep.label} <span className="text-muted">({plan.keep.detail})</span>
                </p>
                <p>
                  <span className="font-medium">{t("settings.cleanup.goes")}</span> {plan.drop.label} <span className="text-muted">({plan.drop.detail})</span>
                </p>
                <p className="text-muted">{t("settings.cleanup.mergeBody", { what: WHAT_MOVES[plan.pair.kind] })}</p>
              </>
            ) : (
              <>
                <p className="text-muted">{plan.drop.detail}</p>
                <p className="text-muted">{plan.pair.kind === "trip" || plan.pair.kind === "country" || plan.pair.kind === "city" ? t("settings.cleanupSection.everythingDeletedToo", { kind: WHAT_MOVES[plan.pair.kind] }) : t("settings.cleanupSection.itsPhotosAreDeletedToo")} You have 30 seconds to undo.</p>
              </>
            )}
          </div>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}
