"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Trash2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { getDocumentActivity, type DocumentEvent } from "@/actions/document-activity";
import { fmtDate } from "@/lib/dates";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { clearOfflineCopies, listOfflineCopies, removeOfflineCopy, type OfflineCopy } from "@/lib/offline-vault";
import { normalizeDocumentType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { announceOfflineChange } from "@/components/documents/offline-copy";
import { EventLine } from "@/components/documents/document-history";

/** Settings → Documents: the encrypted copies on this device, and the documents' activity log. */
export function DocumentPrivacySection() {
  const confirm = useConfirm();
  const [copies, setCopies] = useState<OfflineCopy[] | null>(null);
  const [events, setEvents] = useState<DocumentEvent[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [all, setAll] = useState(false);

  const loadCopies = () => void listOfflineCopies().then(setCopies);
  useEffect(() => {
    loadCopies();
    void getDocumentActivity().then((res) => {
      if (!res.ok) return void setEvents([]);
      setEvents(res.data.events);
      setMissing(res.data.missing);
    });
  }, []);

  const removeAll = async () => {
    if (!(await confirm({ title: "Remove offline copies?", description: "Every encrypted copy and the offline passphrase are removed from this device. Your documents in Atlas are not affected.", confirmLabel: "Remove copies" }))) return;
    await clearOfflineCopies();
    announceOfflineChange();
    loadCopies();
    toast.success("Offline copies removed from this device");
  };

  const shown = all ? (events ?? []) : (events ?? []).slice(0, 10);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <WifiOff className="size-4 text-accent" /> Offline copies on this device
          </span>
          <Button variant="ghost" size="sm" asChild>
            <a href="/offline-documents">
              <ExternalLink /> Open offline documents
            </a>
          </Button>
        </div>
        {copies === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : copies.length ? (
          <>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {copies.map((c) => {
                const m = DOCUMENT_TYPE_META[normalizeDocumentType(c.type)];
                return (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <m.icon className="size-4 shrink-0 text-accent" />
                    <span className="min-w-0 flex-1">
                      {m.label} <span className="text-muted">· saved {fmtDate(c.savedAt)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove the ${m.label.toLowerCase()} copy`}
                      onClick={async () => {
                        await removeOfflineCopy(c.id);
                        announceOfflineChange();
                        loadCopies();
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <Button variant="danger" size="sm" className="self-start" onClick={() => void removeAll()}>
              <Trash2 /> Remove offline copies
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted">None. Open a document and choose Save offline to keep an encrypted copy here. Signing out removes them.</p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <span className="font-medium">Activity</span>
        {events === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : missing ? (
          <p className="text-sm text-muted">The activity log starts once supabase/migrations/027_documents.sql has been run.</p>
        ) : events.length ? (
          <>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {shown.map((e) => (
                <EventLine key={e.id} e={e} withTitle />
              ))}
            </ul>
            {events.length > 10 && (
              <Button variant="link" size="sm" className="self-start" onClick={() => setAll((a) => !a)}>
                {all ? "Show less" : `Show all ${events.length}`}
              </Button>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">Nothing yet. Views, downloads, shares and changes show here for 12 months.</p>
        )}
      </div>
    </div>
  );
}
