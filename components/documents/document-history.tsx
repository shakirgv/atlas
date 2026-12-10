"use client";
import { useEffect, useState } from "react";
import { ChevronDown, ScrollText } from "lucide-react";
import { getDocumentHistory, type DocumentEvent } from "@/actions/document-activity";
import { format } from "date-fns";

/** Plain-English names for the stored actions. */
export const EVENT_LABELS: Record<string, string> = {
  uploaded: "Uploaded",
  edited: "Edited",
  replaced: "Replaced by a new version",
  deleted: "Deleted",
  viewed: "Viewed",
  downloaded: "Downloaded",
  watermarked: "Watermarked copy saved",
  offline_saved: "Offline copy saved",
  emergency_created: "Added to an emergency link",
  emergency_opened: "Opened through an emergency link",
  emergency_revoked: "Emergency link revoked",
};

export const fmtEventTime = (iso: string) => format(new Date(iso), "dd MMM yyyy, HH:mm");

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
    <section aria-label="History" className="mt-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-sm font-semibold">
        <ScrollText className="size-4 text-accent" /> History
        <ChevronDown className={`ml-auto size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2">
          {events === null ? (
            <p className="text-xs text-muted">Loading…</p>
          ) : missing ? (
            <p className="text-xs text-muted">History starts once migration 027 has been run.</p>
          ) : events.length ? (
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {events.map((e) => (
                <EventLine key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Nothing recorded yet. Views, downloads, shares and changes show here for 12 months.</p>
          )}
        </div>
      )}
    </section>
  );
}
