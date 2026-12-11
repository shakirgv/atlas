"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, useTransition } from "react";
import { HardDrive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cleanUpOriginals, storageReport, type StorageKind, type StorageReport } from "@/actions/storage";
import { fmtBytes } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Collapsible, EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

const KIND_LABEL: Record<StorageKind, string> = {
  get photos() { return tr("settings.storageSection.kinds.photos"); },
  get receipts() { return tr("settings.storageSection.kinds.receipts"); },
  get documents() { return tr("settings.storageSection.kinds.documents"); },
  get covers() { return tr("settings.storageSection.kinds.covers"); },
  get other() { return tr("settings.storageSection.kinds.other"); },
};

/** Settings → Storage: what takes space in your photo and document storage, and one safe clean-up. */
export function StorageSection() {
  const tx = useTranslations();
  const confirm = useConfirm();
  const [data, setData] = useState<StorageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const load = useCallback(() => void storageReport().then((r) => (r.ok ? (setData(r.data), setError(null)) : setError(r.error))), []);
  useEffect(load, [load]);

  const clean = async () => {
    if (!data) return;
    const ok = await confirm({
      title: tx("settings.storage.cleanUpTitle", { count: data.originals.count }),
      description: tx("settings.storage.cleanUpBody", { size: fmtBytes(data.originals.bytes) }),
      confirmLabel: tx("settings.storage.cleanUpOriginals"),
    });
    if (!ok) return;
    start(async () => {
      const r = await cleanUpOriginals();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.count ? tx("settings.storageSection.originalsRemoved", { count: r.data.count }) : tx("settings.storageSection.nothingCleanUp"));
      load();
    });
  };

  return (
    <SettingsSection id="storage" icon={HardDrive} title={tx("settings.storage.title")} description={tx("settings.storage.description")} status={data ? <StatusChip>{fmtBytes(data.total)}</StatusChip> : null}>
      {error ? (
        <EmptyState>{error}</EmptyState>
      ) : !data ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : (
        <>
          <SettingRow full label={tx("settings.storage.byType")}>
            {data.byKind.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {data.byKind.map((k) => (
                  <div key={k.kind} className="rounded-lg border border-border p-3">
                    <div className="text-lg font-semibold tabular-nums">{fmtBytes(k.bytes)}</div>
                    <div className="text-xs text-muted">
                      {KIND_LABEL[k.kind]} · {tx("settings.storageSection.files", { count: k.files })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState>{tx("settings.storage.noFiles")}</EmptyState>
            )}
          </SettingRow>
          {data.largest.length ? (
            <SettingRow full label={tx("settings.storage.largest")}>
              <Collapsible id="storage-largest" title={tx("settings.storage.largest10")} summary={fmtBytes(data.largest.reduce((n, f) => n + f.bytes, 0))}>
                <ol className="divide-y divide-border text-sm">
                  {data.largest.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate">
                        {f.label} <span className="text-xs text-muted">· {KIND_LABEL[f.kind]}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted">{fmtBytes(f.bytes)}</span>
                    </li>
                  ))}
                </ol>
              </Collapsible>
            </SettingRow>
          ) : null}
          {data.byTrip.length ? (
            <SettingRow full label={tx("settings.storage.byTrip")}>
              <Collapsible id="storage-trips" title={`${data.byTrip.length} ${data.byTrip.length === 1 ? "group" : "groups"}`} summary={data.byTrip[0] ? tx("settings.storage.usesMost", { title: data.byTrip[0].title }) : undefined}>
                <ul className="divide-y divide-border text-sm">
                  {data.byTrip.map((t) => (
                    <li key={t.tripId ?? "none"} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate">{t.title}</span>
                      <span className="shrink-0 tabular-nums text-muted">
                        {fmtBytes(t.bytes)} · {t.files.toLocaleString()} {t.files === 1 ? "file" : "files"}
                      </span>
                    </li>
                  ))}
                </ul>
              </Collapsible>
            </SettingRow>
          ) : null}
          <SettingRow label={tx("settings.storage.cleanUpOriginals")} hint={data.originals.count ? tx("settings.storage.cleanUpHint", { count: data.originals.count, size: fmtBytes(data.originals.bytes) }) : tx("settings.storage.cleanUpNone")}>
            <Button size="sm" variant="secondary" disabled={!data.originals.count || busy} onClick={() => void clean()}>
              {busy ? <Loader2 className="animate-spin" /> : null} {tx("settings.storage.cleanUp")}
            </Button>
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
