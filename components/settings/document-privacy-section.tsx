"use client";
import { fmtBytes } from "@/lib/format";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ExternalLink, FileLock, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getDocumentActivity, type DocumentEvent } from "@/actions/document-activity";
import { fmtDate } from "@/lib/dates";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { changeOfflinePassphrase, clearOfflineCopies, hasOfflinePassphrase, listOfflineCopies, OFFLINE_MIN_PASSPHRASE, offlineSupported, passphraseStrength, removeOfflineCopy, type OfflineCopy } from "@/lib/offline-vault";
import { EVENT_LABELS } from "@/lib/document-event-labels";
import { groupActivity } from "@/lib/activity-log";
import { normalizeDocumentType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { announceOfflineChange } from "@/components/documents/offline-copy";
import { ActivityLine } from "./activity-section";
import { DangerRow, EmptyState, SettingRow, SettingsSection, SettingsSubheading, StatusChip } from "./ui";

const STRENGTH = ["Too short", "Weak", "Fair", "Good", "Strong"] as const;
const STRENGTH_COLOR = ["var(--danger)", "var(--danger)", "var(--accent)", "var(--visited)", "var(--visited)"];

const bytes = fmtBytes;
const noop = () => () => {};

function PassphraseDialog({ hasOne, onDone }: { hasOne: boolean; onDone: (changed: boolean) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const strength = passphraseStrength(next);
  const valid = next.length >= OFFLINE_MIN_PASSPHRASE && next === again && (!hasOne || current.length > 0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await changeOfflinePassphrase(hasOne ? current : null, next);
      toast.success(hasOne ? "Offline passphrase changed ✓" : "Offline passphrase set ✓");
      onDone(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't change the passphrase");
    } finally {
      setBusy(false);
    }
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onDone(false)}
      title={hasOne ? "Change the offline passphrase" : "Set an offline passphrase"}
      description="It encrypts the copies on this device. It isn't your account password or PIN, and it can't be recovered."
      footer={
        <Button type="submit" form="offline-pass" disabled={!valid || busy}>
          {busy ? "Saving…" : "Save passphrase"}
        </Button>
      }
    >
      <form id="offline-pass" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        {hasOne ? (
          <Field label="Current passphrase" htmlFor="op-current">
            <Input id="op-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        ) : null}
        <Field label={`New passphrase (at least ${OFFLINE_MIN_PASSPHRASE} characters)`} htmlFor="op-new">
          <Input id="op-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2" aria-live="polite">
          <div className="flex h-1.5 flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className="flex-1 rounded-full bg-border" style={strength >= i ? { background: STRENGTH_COLOR[strength] } : undefined} />
            ))}
          </div>
          <span className="w-20 text-right text-xs text-muted">{next ? STRENGTH[strength] : ""}</span>
        </div>
        <Field label="Repeat the new passphrase" htmlFor="op-again" error={again && again !== next ? "Doesn't match" : undefined}>
          <Input id="op-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}

/** Settings → Documents & offline: copies on this device, their passphrase and storage, and recent activity. */
export function DocumentPrivacySection() {
  const confirm = useConfirm();
  const [copies, setCopies] = useState<OfflineCopy[] | null>(null);
  const [hasPass, setHasPass] = useState(false);
  const [usage, setUsage] = useState<{ used: number; quota: number; cache: number } | null>(null);
  const [events, setEvents] = useState<DocumentEvent[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const supported = useSyncExternalStore(noop, offlineSupported, () => false);

  const loadCopies = () => {
    void listOfflineCopies().then(setCopies);
    void hasOfflinePassphrase().then(setHasPass, () => setHasPass(false));
  };
  const loadUsage = async () => {
    let cache = 0;
    if (typeof caches !== "undefined") {
      for (const name of await caches.keys()) {
        if (!name.startsWith("atlas")) continue;
        const c = await caches.open(name);
        for (const req of await c.keys()) {
          const res = await c.match(req);
          const len = Number(res?.headers.get("content-length") ?? 0);
          cache += len;
        }
      }
    }
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : { usage: 0, quota: 0 };
    setUsage({ used: est.usage ?? 0, quota: est.quota ?? 0, cache });
  };
  useEffect(() => {
    loadCopies();
    const t = setTimeout(() => void loadUsage(), 0);
    void getDocumentActivity().then((res) => {
      if (!res.ok) return void setEvents([]);
      setEvents(res.data.events);
      setMissing(res.data.missing);
    });
    return () => clearTimeout(t);
  }, []);

  const groups = useMemo(() => groupActivity((events ?? []).map((e) => ({ id: e.id, at: e.at, category: "document" as const, action: EVENT_LABELS[e.action] ?? e.action, title: e.title, detail: e.action === "emergency_opened" ? null : e.detail, newDevice: false, documentId: e.documentId }))).slice(0, 5), [events]);

  const removeAll = async () => {
    if (!(await confirm({ title: "Remove offline copies?", description: "Every encrypted copy and the offline passphrase are removed from this device. Your documents in Atlas are not affected.", confirmLabel: "Remove copies" }))) return;
    await clearOfflineCopies();
    announceOfflineChange();
    loadCopies();
    void loadUsage();
    toast.success("Offline copies removed from this device");
  };
  const clearCache = async () => {
    if (!(await confirm({ title: "Clear the offline cache?", description: "Pages and files kept for offline use are downloaded again when needed. Encrypted document copies stay.", confirmLabel: "Clear cache", destructive: false }))) return;
    if (typeof caches !== "undefined") for (const name of await caches.keys()) if (name.startsWith("atlas")) await caches.delete(name);
    void loadUsage();
    toast.success("Offline cache cleared ✓");
  };

  return (
    <SettingsSection id="documents" icon={FileLock} title="Documents & offline" description="Encrypted copies on this device, their passphrase and storage, and recent document activity." status={copies?.length ? <StatusChip tone="ok">{copies.length} offline</StatusChip> : null}>
      <SettingsSubheading first>Offline copies</SettingsSubheading>
      <SettingRow id="s-offline-copies" full label="On this device" hint="Open a document and choose Save offline to keep an encrypted copy here. Signing out removes them.">
        {copies === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : copies.length ? (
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
        ) : (
          <EmptyState>No offline copies on this device.</EmptyState>
        )}
        <Button variant="ghost" size="sm" className="self-start" asChild>
          <a href="/offline-documents">
            <ExternalLink /> Open offline documents
          </a>
        </Button>
      </SettingRow>
      <SettingRow id="s-offline-passphrase" label="Offline passphrase" hint={hasPass ? "Set on this device. Changing it re-encrypts every copy here." : `Asked the first time you save a copy. At least ${OFFLINE_MIN_PASSPHRASE} characters.`}>
        {hasPass ? <StatusChip tone="ok">Set ✓</StatusChip> : <StatusChip>Not set</StatusChip>}
        <Button size="sm" variant="secondary" disabled={!supported} onClick={() => setEditing(true)}>
          {hasPass ? "Change" : "Set"}
        </Button>
      </SettingRow>
      <SettingRow id="s-offline-storage" label="Storage on this device" hint={usage ? `Atlas uses ${bytes(usage.used)}${usage.quota ? ` of ${bytes(usage.quota)} allowed` : ""}: encrypted copies (IndexedDB) and ${bytes(usage.cache)} of offline pages and files (cache).` : "Measuring…"}>
        <Button size="sm" variant="secondary" onClick={() => void clearCache()}>
          Clear offline cache
        </Button>
      </SettingRow>

      <SettingsSubheading>Recent activity</SettingsSubheading>
      <SettingRow full label="Last 5 events" hint="Views, downloads, shares and changes. Repeats in a row are shown once.">
        {events === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : missing ? (
          <EmptyState>The activity log starts once supabase/migrations/027_documents.sql has been run.</EmptyState>
        ) : groups.length ? (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {groups.map((g) => (
              <ActivityLine key={g.first.id} g={g} />
            ))}
          </ul>
        ) : (
          <EmptyState>Nothing yet. Views, downloads, shares and changes show here for 12 months.</EmptyState>
        )}
        <Link href="/settings/security#activity" className="text-sm font-medium text-accent">
          Show all activity
        </Link>
      </SettingRow>

      <DangerRow label="Remove offline copies" hint="Every encrypted copy and the passphrase leave this device. Documents in Atlas stay.">
        <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft" disabled={!copies?.length && !hasPass} onClick={() => void removeAll()}>
          <Trash2 /> Remove
        </Button>
      </DangerRow>
      {editing ? (
        <PassphraseDialog
          hasOne={hasPass}
          onDone={(changed) => {
            setEditing(false);
            if (changed) loadCopies();
          }}
        />
      ) : null}
    </SettingsSection>
  );
}
