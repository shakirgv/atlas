"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useTransition } from "react";
import { FilePen, Images, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteMemory, publishMemory } from "@/actions/memories";
import type { MemoryVM } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";

/** Memories saved as drafts: only here, until I publish them. */
export function MemoryDrafts({ drafts, tripTitle, onEdit }: { drafts: MemoryVM[]; tripTitle: (id: string) => string | null; onEdit: (id: string) => void }) {
  const t = useTranslations();
  if (!drafts.length) return null;
  const sorted = [...drafts].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return (
    <section aria-label={t("memories.drafts.title")} className="card flex flex-col gap-3 p-4 sm:p-5" data-testid="memory-drafts">
      <div className="flex items-center gap-2">
        <FilePen className="size-4 text-muted" />
        <h2 className="font-semibold">{t("memories.drafts.title")}</h2>
        <span className="text-sm text-muted">{tr("units.drafts", { count: drafts.length })} · only you see them here until you publish</span>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {sorted.map((m) => (
          <DraftRow key={m.id} memory={m} trip={tripTitle(m.trip_id)} onEdit={() => onEdit(m.id)} />
        ))}
      </ul>
    </section>
  );
}

function DraftRow({ memory, trip, onEdit }: { memory: MemoryVM; trip: string | null; onEdit: () => void }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const excerpt = (memory.body ?? "").replace(/[#*_>`[\]]/g, "").trim();
  const publish = () =>
    start(async () => {
      const res = await publishMemory(memory.id);
      if (!res.ok) toast.error(res.error);
      else toast.success(t("memories.composer.published"));
    });
  const remove = async () => {
    if (!(await confirm({ title: t("memories.drafts.deleteTitle"), description: t("memories.drafts.deleteDescription"), confirmLabel: t("memories.drafts.deleteConfirm"), destructive: true }))) return;
    start(async () => {
      const res = await deleteMemory(memory.id);
      if (!res.ok) toast.error(res.error);
      else toast.success(t("memories.drafts.deleted"));
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">{memory.title || t("memories.drafts.untitled")}</span>
        <span className="block truncate text-sm text-muted">
          {[trip, fmtDate(memory.date)].filter(Boolean).join(" · ")}
          {memory.photos.length ? (
            <>
              {" · "}
              <Images className="inline size-3.5 align-[-2px]" /> {memory.photos.length}
            </>
          ) : null}
          {excerpt ? ` · ${excerpt.slice(0, 90)}` : ""}
        </span>
      </button>
      <div className="flex gap-1.5">
        <Button size="sm" variant="ghost" onClick={remove} disabled={pending} aria-label={t("memories.drafts.delete")}>
          <Trash2 />
        </Button>
        <Button size="sm" variant="secondary" onClick={onEdit} disabled={pending}>
          <Pencil /> {t("memories.drafts.continue")}
        </Button>
        <Button size="sm" onClick={publish} disabled={pending}>
          <Send /> {t("memories.composer.publish")}
        </Button>
      </div>
    </li>
  );
}
