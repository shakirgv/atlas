"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useTransition } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { patchMemory } from "@/actions/memories";
import type { MemoryVM } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import type { MemoryConflict } from "@/lib/memory-checks";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

/** Every memory whose date, day, city or place disagree, each with its one-click fixes. */
export function CheckMemoriesDialog({ rows, onOpenChange, onOpen, onEdit }: { rows: { memory: MemoryVM; conflicts: MemoryConflict[] }[]; onOpenChange: (o: boolean) => void; onOpen: (id: string) => void; onEdit: (id: string) => void }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const fix = (id: string, patch: Parameters<typeof patchMemory>[1]) =>
    start(async () => {
      const res = await patchMemory(id, patch);
      if (!res.ok) toast.error(res.error);
      else toast.success(t("memories.composer.updated"));
    });
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} title={t("memories.checks.menu")} description={rows.length ? t("memories.checkMemoriesDialog.whereDateDayCityPlace", { memories: tr("units.memories", { count: rows.length }) }) : undefined} className="max-w-xl">
      {!rows.length ? (
        <p className="flex items-center gap-2 rounded-xl bg-visited-soft p-4 text-sm">
          <CheckCircle2 className="size-4 text-visited" /> {t("memories.checkMemoriesDialog.everyMemorysDateDayCity")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3 pb-2">
          {rows.map(({ memory, conflicts }) => (
            <li key={memory.id} className="rounded-xl border border-border p-3">
              <button type="button" onClick={() => (onOpenChange(false), onOpen(memory.id))} className="flex w-full items-center justify-between gap-2 text-start">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{memory.title || t("memories.checks.untitled")}</span>
                  <span className="block text-xs text-muted">{fmtDate(memory.date, "EEE, d MMM yyyy")}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted" />
              </button>
              <ul className="mt-2 flex flex-col gap-2">
                {conflicts.map((c) => (
                  <li key={c.kind} className="text-sm">
                    <p className="flex gap-2">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b57a14] dark:text-planned" /> {c.message}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 ps-6">
                      {c.fixes.map((f) => (
                        <Button key={f.label} size="sm" variant="secondary" className="h-8" disabled={pending} onClick={() => ("patch" in f ? fix(memory.id, f.patch) : (onOpenChange(false), onEdit(memory.id)))}>
                          {f.label}
                        </Button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </ResponsiveDialog>
  );
}
