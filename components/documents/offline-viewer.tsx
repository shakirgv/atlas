"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, Download, FileText, Loader2, Lock, LockOpen, WifiOff } from "lucide-react";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { fmtDate } from "@/lib/dates";
import { listOfflineCopies, openOfflineCopy, unlockOffline, type OfflineCopy } from "@/lib/offline-vault";
import { normalizeDocumentType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

type Opened = { id: string; title: string; mime: string | null; name: string | null; url: string };

/**
 * Offline documents: the encrypted copies on this device, opened with the offline passphrase. Works with
 * the network off (the page is kept by the service worker); the key lives in memory only while it's open.
 */
export function OfflineViewer() {
  const t = useTranslations();
  const [copies, setCopies] = useState<OfflineCopy[] | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    void listOfflineCopies().then(setCopies);
  }, []);
  // A decrypted file only lives as a blob URL while it's shown.
  useEffect(() => () => void (opened && URL.revokeObjectURL(opened.url)), [opened]);

  const unlock = () =>
    start(async () => {
      setError(null);
      try {
        const k = await unlockOffline(pass);
        const names: Record<string, string> = {};
        for (const c of copies ?? []) {
          try {
            names[c.id] = (await openOfflineCopy(k, c.id)).title;
          } catch {
            names[c.id] = tr("documents.offline.viewer.wrongKeyCopy");
          }
        }
        setTitles(names);
        setKey(k);
        setPass("");
      } catch (e) {
        setError(e instanceof Error ? e.message : t("documents.offline.viewer.unlockFailed"));
      }
    });

  const show = (id: string) =>
    start(async () => {
      if (!key) return;
      try {
        const c = await openOfflineCopy(key, id);
        setOpened({ id, title: c.title, mime: c.mime, name: c.name, url: URL.createObjectURL(new Blob([c.bytes], { type: c.mime ?? "application/octet-stream" })) });
      } catch {
        setError(t("documents.offline.viewer.cantOpen"));
      }
    });

  const lock = () => {
    setOpened(null);
    setKey(null);
    setTitles({});
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted">
            <WifiOff className="size-3.5" /> {t("documents.offline.viewer.worksOffline")}
          </p>
          <h1 className="font-display text-3xl font-semibold">{t("documents.offline.viewer.pageTitle")}</h1>
          <p className="text-sm text-muted">{t("documents.offline.viewer.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          {key && (
            <Button variant="secondary" size="sm" onClick={lock}>
              <Lock /> {t("documents.offline.viewer.lock")}
            </Button>
          )}
          <Button variant="ghost" size="sm" asChild>
            <a href="/documents">
              <ArrowLeft /> {t("documents.emergency.documents")}
            </a>
          </Button>
        </div>
      </header>

      {copies === null ? (
        <Loader2 className="mx-auto size-6 animate-spin text-muted" />
      ) : !copies.length ? (
        <p className="card p-6 text-center text-sm text-muted">{t("documents.offline.viewer.empty")}</p>
      ) : !key ? (
        <form
          className="card flex flex-col gap-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            unlock();
          }}
        >
          <Field label={t("documents.offline.passphrase")} htmlFor="offline-unlock" error={error ?? undefined}>
            <Input id="offline-unlock" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
          </Field>
          <Button type="submit" disabled={pending || !pass} className="self-start">
            {pending ? <Loader2 className="animate-spin" /> : <LockOpen />} {t("sos.private.unlock")} {copies.length === 1 ? "1 copy" : `${copies.length} copies`}
          </Button>
        </form>
      ) : (
        <ul className="card flex flex-col divide-y divide-border">
          {copies.map((c) => {
            const m = DOCUMENT_TYPE_META[normalizeDocumentType(c.type)];
            return (
              <li key={c.id}>
                <button type="button" onClick={() => show(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-start text-sm hover:bg-ink/5">
                  <m.icon className="size-5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{titles[c.id] ?? m.label}</span>
                    <span className="text-xs text-muted">
                      {tr("documents.offline.viewer.savedOn", { type: m.label, date: fmtDate(c.savedAt) })}
                    </span>
                  </span>
                  <FileText className="size-4 text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {opened && (
        <section aria-label={opened.title} className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="truncate text-lg font-semibold">{opened.title}</h2>
            <Button variant="secondary" size="sm" asChild>
              <a href={opened.url} download={opened.name ?? opened.title}>
                <Download /> {t("documents.offline.viewer.saveFile")}
              </a>
            </Button>
          </div>
          {opened.mime?.startsWith("image/") ? (
            <img src={opened.url} alt={opened.title} className="mx-auto max-h-[75vh] rounded-xl object-contain" />
          ) : opened.mime === "application/pdf" ? (
            <iframe src={opened.url} title={opened.title} className="h-[75vh] w-full rounded-xl border border-border bg-white" />
          ) : (
            <p className="text-sm text-muted">{t("documents.offline.viewer.cantShow")}</p>
          )}
        </section>
      )}
    </main>
  );
}
