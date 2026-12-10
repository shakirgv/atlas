"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { HardDrive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cleanUpOriginals, storageReport, type StorageKind, type StorageReport } from "@/actions/storage";
import { fmtBytes } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Collapsible, EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

const KIND_LABEL: Record<StorageKind, string> = { photos: "Photos", receipts: "Receipts", documents: "Documents", covers: "Covers", other: "Other" };

/** Settings → Storage: what takes space in your photo and document storage, and one safe clean-up. */
export function StorageSection() {
  const confirm = useConfirm();
  const [data, setData] = useState<StorageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const load = useCallback(() => void storageReport().then((r) => (r.ok ? (setData(r.data), setError(null)) : setError(r.error))), []);
  useEffect(load, [load]);

  const clean = async () => {
    if (!data) return;
    const ok = await confirm({
      title: `Replace ${data.originals.count} originals with their 1024 px copies?`,
      description: `Frees about ${fmtBytes(data.originals.bytes)}. Photos stay sharp on screen, but full-size downloads are gone. Documents are never touched. This can't be undone.`,
      confirmLabel: "Clean up originals",
    });
    if (!ok) return;
    start(async () => {
      const r = await cleanUpOriginals();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.count ? `${r.data.count} originals removed` : "Nothing to clean up");
      load();
    });
  };

  return (
    <SettingsSection id="storage" icon={HardDrive} title="Storage" description="Photos, receipts and documents in your Supabase storage. Offline copies on this device are under Documents & offline." status={data ? <StatusChip>{fmtBytes(data.total)}</StatusChip> : null}>
      {error ? (
        <EmptyState>{error}</EmptyState>
      ) : !data ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : (
        <>
          <SettingRow full label="By type">
            {data.byKind.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {data.byKind.map((k) => (
                  <div key={k.kind} className="rounded-lg border border-border p-3">
                    <div className="text-lg font-semibold tabular-nums">{fmtBytes(k.bytes)}</div>
                    <div className="text-xs text-muted">
                      {KIND_LABEL[k.kind]} · {k.files.toLocaleString()} {k.files === 1 ? "file" : "files"}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState>No files yet.</EmptyState>
            )}
          </SettingRow>
          {data.largest.length ? (
            <SettingRow full label="Largest files">
              <Collapsible id="storage-largest" title="10 largest files" summary={fmtBytes(data.largest.reduce((n, f) => n + f.bytes, 0))}>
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
            <SettingRow full label="By trip">
              <Collapsible id="storage-trips" title={`${data.byTrip.length} ${data.byTrip.length === 1 ? "group" : "groups"}`} summary={data.byTrip[0] ? `${data.byTrip[0].title} uses the most` : undefined}>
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
          <SettingRow label="Clean up originals" hint={data.originals.count ? `${data.originals.count} photos have a 1024 px copy; removing their originals frees about ${fmtBytes(data.originals.bytes)}. Documents are never touched.` : "Every photo already uses its smaller copy, or has none."}>
            <Button size="sm" variant="secondary" disabled={!data.originals.count || busy} onClick={() => void clean()}>
              {busy ? <Loader2 className="animate-spin" /> : null} Clean up
            </Button>
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
