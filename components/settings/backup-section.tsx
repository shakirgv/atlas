"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Download, FileJson, KeyRound, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { backupFiles, markBackupDone } from "@/actions/backup";
import { savePrefs } from "@/actions/settings";
import { decryptBackup, encryptBackup, isEncryptedBackup } from "@/lib/backup-crypto";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { readPrefs, type Prefs } from "@/lib/prefs";
import type { ImportMode, ImportSummary } from "@/lib/import-match";
import { APP_NAME } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { autosave, SELECT_W, SettingRow, SettingsSection, StatusChip } from "./ui";

type Preview = { added: string; matched: string; summary: ImportSummary };
const MODE_LABEL: Record<ImportMode, string> = {
  get skip() { return tr("settings.backupSection.modes.skip"); },
  get merge() { return tr("settings.backupSection.modes.merge"); },
  get copy() { return tr("settings.backupSection.modes.copy"); },
};
const MODE_HINT: Record<ImportMode, string> = {
  get skip() { return tr("settings.backupSection.modes.skipHint"); },
  get merge() { return tr("settings.backupSection.modes.mergeHint"); },
  get copy() { return tr("settings.backupSection.modes.copyHint"); },
};

function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Settings → Export & backup: JSON / CSV / full ZIP (optionally encrypted), import with duplicate handling, reminder. */
export function BackupSection({ lastBackupAt, prefs, now: serverNow }: { lastBackupAt: string | null; prefs: unknown; now: number }) {
  const t = useTranslations();
  const router = useRouter();
  const [reminder, setReminder] = useState<Prefs["backupReminder"]>(readPrefs(prefs).backupReminder);
  const [last, setLastAt] = useState(lastBackupAt);
  const [now, setNow] = useState(serverNow);
  const setLast = (iso: string) => {
    setLastAt(iso);
    setNow(Date.parse(iso));
  };
  const days = last ? Math.max(0, Math.floor((now - Date.parse(last)) / 86_400_000)) : null;

  // ZIP
  const [zipOpen, setZipOpen] = useState(false);
  const [zipPass, setZipPass] = useState("");
  const [zipProgress, setZipProgress] = useState<string | null>(null);
  // Import
  const fileRef = useRef<HTMLInputElement>(null);
  const [importText, setImportText] = useState<string | null>(null);
  const [mode, setMode] = useState<ImportMode>("skip");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [importing, setImporting] = useState(false);
  // Open an encrypted backup
  const encRef = useRef<HTMLInputElement>(null);
  const [encFile, setEncFile] = useState<File | null>(null);
  const [encPass, setEncPass] = useState("");

  const stamp = () => new Date().toISOString().slice(0, 10);

  const buildZip = async () => {
    if (zipPass && zipPass.length < 8) return void toast.error(t("settings.backup.passphraseShort"));
    setZipProgress(t("settings.backupSection.collecting"));
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const json = await fetch("/api/export?format=json&part=zip");
      if (!json.ok) throw new Error(t("settings.backup.exportFailed"));
      zip.file("atlas-data.json", await json.text());
      const csv = await fetch("/api/export?format=csv&part=zip");
      if (csv.ok) zip.file("expenses.csv", await csv.text());
      const res = await backupFiles();
      if (!res.ok) throw new Error(res.error);
      const { files, lockedSkipped } = res.data;
      const total = files.reduce((n, f) => n + f.bytes, 0);
      let done = 0;
      let failed = 0;
      for (const [i, f] of files.entries()) {
        setZipProgress(t("settings.backupSection.addingFiles", { n: i + 1, total: files.length, done: fmtBytes(done), size: fmtBytes(total) }));
        try {
          const r = await fetch(f.url);
          if (!r.ok) throw new Error();
          zip.file(f.zipPath, await r.arrayBuffer());
          done += f.bytes;
        } catch {
          failed++;
        }
      }
      if (lockedSkipped) zip.file("README.txt", `${t("settings.backupSection.lockedReadme", { count: lockedSkipped })}\n`);
      setZipProgress(t("settings.backupSection.compressing"));
      let bytes = (await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } })) as Uint8Array<ArrayBuffer>;
      const encrypted = Boolean(zipPass);
      if (encrypted) {
        setZipProgress(t("settings.backupSection.encrypting"));
        bytes = await encryptBackup(bytes, zipPass);
      }
      const base = `${APP_NAME.toLowerCase()}-backup-${stamp()}`;
      save(encrypted ? `${base}.atlasbackup` : `${base}.zip`, bytes, encrypted ? "application/octet-stream" : "application/zip");
      await markBackupDone({ files: files.length - failed, encrypted });
      setLast(new Date().toISOString());
      setZipOpen(false);
      setZipPass("");
      toast.success(t(encrypted ? "settings.backupSection.savedEncrypted" : "settings.backupSection.saved", { count: files.length - failed }), failed ? { description: t("settings.backupSection.filesCouldntDownloadedAreMissing", { failed }) } : undefined);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.backup.backupFailed"));
    } finally {
      setZipProgress(null);
    }
  };

  const runPreview = async (text: string, m: ImportMode) => {
    setPreview(null);
    const res = await fetch(`/api/import?mode=${m}&dry=1`, { method: "POST", body: text, headers: { "Content-Type": "application/json" } });
    const json = (await res.json()) as { ok?: boolean; error?: string; summary?: ImportSummary; text?: { added: string; matched: string } };
    if (!res.ok || !json.ok) {
      setImportText(null);
      return void toast.error(json.error ?? t("settings.backup.cantImport"));
    }
    setPreview({ added: json.text?.added ?? "", matched: json.text?.matched ?? "", summary: json.summary! });
  };

  const pick = async (file: File) => {
    const text = await file.text();
    setImportText(text);
    await runPreview(text, mode);
  };

  const doImport = async () => {
    if (!importText) return;
    setImporting(true);
    try {
      const res = await fetch(`/api/import?mode=${mode}`, { method: "POST", body: importText, headers: { "Content-Type": "application/json" } });
      const json = (await res.json()) as { ok?: boolean; error?: string; text?: { added: string } };
      if (!res.ok || !json.ok) throw new Error(json.error ?? t("settings.data.importFailed"));
      toast.success(t("settings.data.importComplete"), { description: t("settings.backup.importAdded", { summary: json.text?.added || t("settings.backup.nothingNew") }) });
      setImportText(null);
      setPreview(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.data.importFailed"));
    } finally {
      setImporting(false);
    }
  };

  const openEncrypted = async () => {
    if (!encFile) return;
    try {
      const data = new Uint8Array(await encFile.arrayBuffer());
      if (!isEncryptedBackup(data)) throw new Error(t("settings.backup.notEncrypted"));
      save(encFile.name.replace(/\.atlasbackup$/, "") + ".zip", await decryptBackup(data, encPass), "application/zip");
      setEncFile(null);
      setEncPass("");
      toast.success(t("settings.backup.decrypted"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.backup.cantOpen"));
    }
  };

  const overdue = reminder !== "off" && (days === null || days >= (reminder === "weekly" ? 7 : 30));
  return (
    <SettingsSection
      id="backup"
      icon={Archive}
      title={t("settings.data.title")}
      description={t("settings.data.description")}
      status={last ? <StatusChip tone={overdue ? "warn" : "ok"}>{days === 0 ? t("settings.backupSection.backedUpToday") : `Last backup ${days} ${days === 1 ? "day" : "days"} ago`}</StatusChip> : <StatusChip tone="warn">{t("settings.backup.noBackup")}</StatusChip>}
    >
      <SettingRow label={t("settings.backup.fullBackup")} hint={t("settings.backup.fullBackupHint")}>
        <Button size="sm" onClick={() => setZipOpen(true)}>
          <Archive /> {t("settings.backup.createBackup")}
        </Button>
      </SettingRow>
      <SettingRow label={t("settings.backup.dataOnly")} hint={last ? t("settings.backup.lastBackupAt", { date: fmtDateTime(last) }) : t("settings.backup.dataOnlyHint")}>
        <Button size="sm" variant="secondary" asChild>
          <a href="/api/export?format=json" onClick={() => setTimeout(() => setLast(new Date().toISOString()), 1500)}>
            <FileJson /> {t("settings.data.exportJson")}
          </a>
        </Button>
        <Button size="sm" variant="secondary" asChild>
          <a href="/api/export?format=csv">
            <Download /> {t("settings.data.exportCsv")}
          </a>
        </Button>
      </SettingRow>
      <SettingRow id="s-backup-reminder" label={t("settings.backup.reminder")} htmlFor="s-backup-reminder-select" hint={t("settings.backup.reminderHint")}>
        <NativeSelect
          id="s-backup-reminder-select"
          className={SELECT_W}
          value={reminder}
          onChange={(e) => {
            const before = reminder;
            const v = e.target.value as Prefs["backupReminder"];
            setReminder(v);
            void autosave(
              () => savePrefs({ backupReminder: v }),
              async () => {
                setReminder(before);
                await savePrefs({ backupReminder: before });
              },
            );
          }}
        >
          <option value="off">{t("common.off")}</option>
          <option value="weekly">{t("settings.backup.weekly")}</option>
          <option value="monthly">{t("settings.backup.monthly")}</option>
        </NativeSelect>
      </SettingRow>
      <SettingRow label={t("settings.backup.import")} hint={t("settings.data.importHint")}>
        <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
          <Upload /> {t("settings.backup.chooseFile")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void pick(f);
            e.target.value = "";
          }}
        />
      </SettingRow>
      <SettingRow label={t("settings.backup.openEncrypted")} hint={t("settings.backup.openEncryptedHint")}>
        <Button size="sm" variant="secondary" onClick={() => encRef.current?.click()}>
          <KeyRound /> {t("settings.backup.chooseFile")}
        </Button>
        <input
          ref={encRef}
          type="file"
          accept=".atlasbackup,application/octet-stream"
          hidden
          onChange={(e) => {
            setEncFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </SettingRow>

      {zipOpen ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && !zipProgress && setZipOpen(false)}
          title={t("settings.backup.dialogTitle")}
          description={t("settings.backup.dialogBody")}
          footer={
            <>
              <Button variant="secondary" onClick={() => setZipOpen(false)} disabled={Boolean(zipProgress)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void buildZip()} disabled={Boolean(zipProgress)}>
                {zipProgress ? <Loader2 className="animate-spin" /> : null} {zipPass ? t("settings.backup.createEncrypted") : t("settings.backup.createBackup")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2 pb-2">
            <label htmlFor="zip-pass" className="text-sm font-medium">
              {t("settings.backup.passphraseOptional")}
            </label>
            <Input id="zip-pass" type="password" autoComplete="new-password" value={zipPass} onChange={(e) => setZipPass(e.target.value)} placeholder={t("settings.backup.passphrasePlaceholder")} />
            <p className="text-xs text-muted">{t("settings.backup.passphraseHint")}</p>
            {zipProgress ? (
              <p role="status" className="text-sm text-muted">
                {zipProgress}
              </p>
            ) : null}
          </div>
        </ResponsiveDialog>
      ) : null}

      {importText ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && !importing && (setImportText(null), setPreview(null))}
          title={t("settings.backup.importTitle")}
          description={t("settings.backup.importBody")}
          footer={
            <>
              <Button variant="secondary" onClick={() => (setImportText(null), setPreview(null))} disabled={importing}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void doImport()} disabled={importing || !preview}>
                {importing ? <Loader2 className="animate-spin" /> : null} {t("settings.backup.import")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 pb-2" role="radiogroup" aria-label={t("settings.backup.ifExists")}>
            {(["skip", "merge", "copy"] as const).map((m) => (
              <label key={m} className="flex cursor-pointer gap-2 text-sm">
                <input
                  type="radio"
                  name="import-mode"
                  checked={mode === m}
                  onChange={() => {
                    setMode(m);
                    void runPreview(importText, m);
                  }}
                />
                <span>
                  <span className="font-medium">{MODE_LABEL[m]}</span>
                  <span className="block text-xs text-muted">{MODE_HINT[m]}</span>
                </span>
              </label>
            ))}
            <div className="rounded-lg border border-border p-3 text-sm" aria-live="polite">
              {!preview ? (
                <Loader2 className="size-4 animate-spin text-muted" />
              ) : (
                <>
                  <p>
                    <span className="font-medium">{t("settings.backup.willAdd")}</span> {preview.added || t("settings.backup.nothingNew")}
                  </p>
                  {preview.matched ? (
                    <p className="text-muted">
                      {t("settings.backup.alreadyHere", { list: preview.matched })}
                      {preview.summary.matchedTrips.length ? ` (${preview.summary.matchedTrips.slice(0, 3).join(", ")}${preview.summary.matchedTrips.length > 3 ? "…" : ""})` : ""}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </ResponsiveDialog>
      ) : null}

      {encFile ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setEncFile(null)}
          title={t("settings.backup.openEncrypted")}
          description={encFile.name}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEncFile(null)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void openEncrypted()} disabled={!encPass}>
                {t("settings.backup.decrypt")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2 pb-2">
            <label htmlFor="enc-pass" className="text-sm font-medium">
              {t("settings.backup.passphrase")}
            </label>
            <Input id="enc-pass" type="password" value={encPass} onChange={(e) => setEncPass(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void openEncrypted()} />
          </div>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}
