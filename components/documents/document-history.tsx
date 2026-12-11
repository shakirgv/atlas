"use client";
import { useTranslations } from "next-intl";
import { fmtDateTime } from "@/lib/format";
import { useEffect, useState } from "react";
import { ChevronDown, ScrollText } from "lucide-react";
import { getDocumentHistory, type DocumentEvent } from "@/actions/document-activity";

export { EVENT_LABELS } from "@/lib/document-event-labels";
import { EVENT_LABELS } from "@/lib/document-event-labels";

export const fmtEventTime = (iso: string) => fmtDateTime(iso);

export function EventLine({ e, withTitle }: { e: DocumentEvent; withTitle?: boolean }) {
  return (
    <li className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
      <span className="min-w-0">
        {withTitle && e.title && <span className="font-medium">{e.title}: </span>}
        {EVENT_LABELS[e.action] ?? e.action}
        {e.detail && e.action !== "emergency_opened" && <span className="text-muted"> · {e.detail}</span>}
      </span>
      <time dateTime={e.at} className="num shrink-0 text-xs text-muted">
        {fmtEventTime(e.at)}
      </time>
    </li>
  );
}

/** The viewer's History: loaded on demand, under the same PIN rule as the document. */
export function DocumentHistory({ docId }: { docId: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<DocumentEvent[] | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!open || events) return;
    let alive = true;
    void getDocumentHistory(docId).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setEvents(res.data.events);
        setMissing(res.data.missing);
      } else setEvents([]);
    });
    return () => {
      alive = false;
    };
  }, [open, events, docId]);

  return (
    <section aria-label={t("documents.history.title")} className="mt-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-sm font-semibold">
        <ScrollText className="size-4 text-accent" /> {t("documents.history.title")}
        <ChevronDown className={`ms-auto size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2">
          {events === null ? (
            <p className="text-xs text-muted">{t("documents.history.loading")}</p>
          ) : missing ? (
            <p className="text-xs text-muted">{t("documents.history.migration")}</p>
          ) : events.length ? (
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {events.map((e) => (
                <EventLine key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{t("documents.history.empty")}</p>
          )}
        </div>
      )}
    </section>
  );
}
