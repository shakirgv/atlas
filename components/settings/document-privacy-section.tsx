"use client";
import { useTranslations } from "next-intl";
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

const STRENGTH = ["tooShort", "weak", "fair", "good", "strong"] as const;
const STRENGTH_COLOR = ["var(--danger)", "var(--danger)", "var(--accent)", "var(--visited)", "var(--visited)"];

const bytes = fmtBytes;
const noop = () => () => {};

function PassphraseDialog({ hasOne, onDone }: { hasOne: boolean; onDone: (changed: boolean) => void }) {
  const t = useTranslations();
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
      toast.success(hasOne ? t("settings.offline.passphraseChanged") : t("settings.documentPrivacySection.offlinePassphraseSet"));
      onDone(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("settings.documentPrivacySection.couldntChangePassphrase"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onDone(false)}
      title={hasOne ? t("settings.documentPrivacySection.changeOfflinePassphrase") : t("settings.documentPrivacySection.setOfflinePassphrase")}
      description={t("settings.offline.passphraseHint")}
      footer={
        <Button type="submit" form="offline-pass" disabled={!valid || busy}>
          {busy ? t("common.saving") : t("settings.documentPrivacySection.savePassphrase")}
        </Button>
      }
    >
      <form id="offline-pass" onSubmit={submit} className="flex flex-col gap-4 pb-2">
        {hasOne ? (
          <Field label={t("settings.offline.currentPassphrase")} htmlFor="op-current">
            <Input id="op-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        ) : null}
        <Field label={t("settings.offline.newPassphrase", { min: OFFLINE_MIN_PASSPHRASE })} htmlFor="op-new">
          <Input id="op-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2" aria-live="polite">
          <div className="flex h-1.5 flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className="flex-1 rounded-full bg-border" style={strength >= i ? { background: STRENGTH_COLOR[strength] } : undefined} />
            ))}
          </div>
          <span className="w-20 text-right text-xs text-muted">{next ? t("settings.documentPrivacySection.strength", { level: STRENGTH[strength]! }) : ""}</span>
        </div>
        <Field label={t("settings.offline.repeatPassphrase")} htmlFor="op-again" error={again && again !== next ? t("settings.security.noMatch") : undefined}>
          <Input id="op-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}

/** Settings → Documents & offline: copies on this device, their passphrase and storage, and recent activity. */
export function DocumentPrivacySection() {
  const tx = useTranslations();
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
    if (!(await confirm({ title: tx("settings.documents.removeAllTitle"), description: tx("settings.documents.removeAllBody"), confirmLabel: tx("settings.documents.removeAllAction") }))) return;
    await clearOfflineCopies();
    announceOfflineChange();
    loadCopies();
    void loadUsage();
    toast.success(tx("settings.documents.removed"));
  };
  const clearCache = async () => {
    if (!(await confirm({ title: tx("settings.offline.clearCacheTitle"), description: tx("settings.offline.clearCacheBody"), confirmLabel: tx("settings.offline.clearCacheAction"), destructive: false }))) return;
    if (typeof caches !== "undefined") for (const name of await caches.keys()) if (name.startsWith("atlas")) await caches.delete(name);
    void loadUsage();
    toast.success(tx("settings.offline.cacheCleared"));
  };

  return (
    <SettingsSection id="documents" icon={FileLock} title={tx("settings.documents.title")} description={tx("settings.documents.description")} status={copies?.length ? <StatusChip tone="ok">{tx("settings.documentPrivacySection.offlineCount", { count: copies.length })}</StatusChip> : null}>
      <SettingsSubheading first>{tx("settings.offline.offlineCopies")}</SettingsSubheading>
      <SettingRow id="s-offline-copies" full label={tx("settings.offline.onThisDevice")} hint={tx("settings.documents.none")}>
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
                    {m.label} <span className="text-muted">· {tx("settings.documentPrivacySection.savedOn", { date: fmtDate(c.savedAt) })}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tx("settings.documents.removeOne", { type: m.label.toLowerCase() })}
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
          <EmptyState>{tx("settings.offline.noCopies")}</EmptyState>
        )}
        <Button variant="ghost" size="sm" className="self-start" asChild>
          <a href="/offline-documents">
            <ExternalLink /> {tx("settings.documents.openViewer")}
          </a>
        </Button>
      </SettingRow>
      <SettingRow id="s-offline-passphrase" label={tx("settings.offline.passphrase")} hint={hasPass ? tx("settings.documentPrivacySection.setDeviceChangingReEncrypts") : tx("settings.documentPrivacySection.askedFirstTimeSaveCopy", { OFFLINE_MIN_PASSPHRASE })}>
        {hasPass ? <StatusChip tone="ok">{tx("settings.offline.set")}</StatusChip> : <StatusChip>{tx("settings.homeFields.notSet")}</StatusChip>}
        <Button size="sm" variant="secondary" disabled={!supported} onClick={() => setEditing(true)}>
          {hasPass ? tx("common.change") : tx("settings.documentPrivacySection.set")}
        </Button>
      </SettingRow>
      <SettingRow id="s-offline-storage" label={tx("settings.offline.storage")} hint={usage ? (usage.quota ? tx("settings.documentPrivacySection.usageQuota", { used: bytes(usage.used), quota: bytes(usage.quota), cache: bytes(usage.cache) }) : tx("settings.documentPrivacySection.usage", { used: bytes(usage.used), cache: bytes(usage.cache) })) : tx("settings.documentPrivacySection.measuring")}>
        <Button size="sm" variant="secondary" onClick={() => void clearCache()}>
          {tx("settings.offline.clearCache")}
        </Button>
      </SettingRow>

      <SettingsSubheading>{tx("settings.offline.recentActivity")}</SettingsSubheading>
      <SettingRow full label={tx("settings.offline.last5")} hint={tx("settings.offline.recentHint")}>
        {events === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : missing ? (
          <EmptyState>{tx("settings.documents.activityMigration")}</EmptyState>
        ) : groups.length ? (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {groups.map((g) => (
              <ActivityLine key={g.first.id} g={g} />
            ))}
          </ul>
        ) : (
          <EmptyState>{tx("settings.documents.activityEmpty")}</EmptyState>
        )}
        <Link href="/settings/security#activity" className="text-sm font-medium text-accent">
          {tx("settings.offline.showAllActivity")}
        </Link>
      </SettingRow>

      <DangerRow label={tx("settings.documents.removeAll")} hint={tx("settings.offline.removeCopiesHint")}>
        <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft" disabled={!copies?.length && !hasPass} onClick={() => void removeAll()}>
          <Trash2 /> {tx("common.remove")}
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
