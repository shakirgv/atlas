"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { CircleCheck, FileText, Plus, TriangleAlert, Upload } from "lucide-react";
import type { DocSlot } from "@/lib/document-slots";
import { slotCounts } from "@/lib/document-slots";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import type { DocumentRow } from "@/lib/types";
import { EmptyState } from "@/components/common/empty-state";
import { SectionTitle } from "@/components/common/page-header";
import { ExpiryChip } from "@/components/documents/expiry-chip";
import { EntryWarningChip } from "@/components/entry/entry-chips";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";

type PassportIssue = { level: "danger"; label: string } | null;

/** One required slot: a link to the document when filled, a grey dashed box with "Upload" when missing. */
function Slot({ slot, onUpload }: { slot: DocSlot; onUpload: () => void }) {
  const t = useTranslations();
  const meta = DOCUMENT_TYPE_META[slot.type] ?? DOCUMENT_TYPE_META.other;
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 ring-1 ring-border">
        <meta.icon className="size-4 text-accent" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{slot.label}</span>
        <span className="truncate text-xs text-muted">{slot.doc ? slot.doc.title : slot.done ? t("countries.documentsTab.tickedOnEntry") : t("countries.documentsTab.missing")}</span>
        {slot.warning && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-danger">
            <TriangleAlert className="size-3.5" /> {slot.warning}
          </span>
        )}
      </span>
    </>
  );
  if (slot.done) {
    return (
      <li>
        {slot.doc ? (
          <Link href={`/documents?open=${slot.doc.id}`} className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface p-3 hover:bg-ink/[0.03]">
            {body}
            <CircleCheck className="size-4 shrink-0 text-visited" aria-label={t("countries.documentsTab.filled")} />
          </Link>
        ) : (
          <div className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface p-3">
            {body}
            <CircleCheck className="size-4 shrink-0 text-visited" aria-label={t("countries.documentsTab.done")} />
          </div>
        )}
      </li>
    );
  }
  return (
    <li className="flex min-h-16 items-center gap-3 rounded-xl border-2 border-dashed border-border p-3 text-muted">
      {body}
      <Button size="sm" variant="secondary" onClick={onUpload} aria-label={t("countries.documentsTab.uploadSlot", { slot: slot.label })}>
        <Upload /> {t("countries.documentsTab.upload")}
      </Button>
    </li>
  );
}

/** Prepare → Documents: what this trip requires, then every document linked to the country. */
export function DocumentsTab({ tripId, tripCountryId, slots, documents, passportId, passportIssue }: { tripId: string; tripCountryId: string; slots: DocSlot[]; documents: DocumentRow[]; passportId: string | null; passportIssue: PassportIssue }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const counts = slotCounts(slots);
  const upload = (slot?: DocSlot) =>
    ws.openQuickAdd({
      kind: "document",
      // A passport belongs to no trip; everything else is filed under this stop.
      ...(slot?.type === "passport" ? {} : { tripId, tripCountryId }),
      draft: slot ? { type: slot.type, title: slot.type === "passport" || slot.type === "insurance" ? "" : slot.label.replace(/^[^:]+:\s*/, "") } : undefined,
    });
  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t("countries.documentsTab.required")}>
        <SectionTitle>
          {t("countries.documentsTab.required")} <span className="num ml-1 text-sm font-normal text-muted">{t("countries.card.stepOf", { done: counts.filled, total: counts.total })}</span>
        </SectionTitle>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((s) => (
            <Slot key={s.key} slot={s} onUpload={() => upload(s)} />
          ))}
        </ul>
      </section>

      <section aria-label={t("documents.allDocuments")}>
        <SectionTitle action={<Button size="sm" onClick={() => upload()}><Plus /> {t("countries.documentsTab.upload")}</Button>}>{tr("units.documents", { count: documents.length })}</SectionTitle>
        {documents.length ? (
          <ul className="card divide-y divide-border">
            {documents.map((d) => {
              const meta = DOCUMENT_TYPE_META[d.type as keyof typeof DOCUMENT_TYPE_META] ?? DOCUMENT_TYPE_META.other;
              const issue = d.id === passportId ? passportIssue : null;
              return (
                <li key={d.id}>
                  <Link href={`/documents?open=${d.id}`} className="flex items-center gap-3 p-4 hover:bg-ink/[0.03]">
                    <span className="grid size-10 place-items-center rounded-xl bg-surface-2 ring-1 ring-border">
                      <meta.icon className="size-5 text-accent" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{d.title}</span>
                      <span className="text-xs text-muted">
                        {meta.label}
                        {d.reference_no ? ` · ${d.reference_no}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {issue && <EntryWarningChip warning={{ id: "passport", ...issue }} />}
                      <ExpiryChip expiry={d.expiry_date} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState compact icon={FileText} title={t("countries.detail.noDocuments")} description={t("countries.detail.noDocumentsHint")} />
        )}
      </section>
    </div>
  );
}
