"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { HardDriveDownload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getDocumentUrl } from "@/actions/documents";
import { logDocumentAction } from "@/actions/document-activity";
import { hasOfflinePassphrase, listOfflineCopies, OFFLINE_MIN_PASSPHRASE, offlineSupported, saveOfflineCopy, unlockOffline, warmOfflineViewer } from "@/lib/offline-vault";
import type { DocumentRow } from "@/lib/types";
import { VAULT_LOCKED } from "@/lib/vault-mask";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

const SEEN_KEY = "atlas:offline-explained";
const CHANGED = "atlas:offline-changed";

/** Tells every list on the page that the copies on this device changed. */
export const announceOfflineChange = () => window.dispatchEvent(new Event(CHANGED));

/** Ids of the documents with an offline copy on this device, kept up to date. */
export function useOfflineIds() {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const load = useCallback(() => void listOfflineCopies().then((l) => setIds(new Set(l.map((c) => c.id)))), []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    window.addEventListener(CHANGED, load);
    return () => {
      clearTimeout(t);
      window.removeEventListener(CHANGED, load);
    };
  }, [load]);
  return ids;
}

/**
 * "Save offline copy": the file is fetched through its 5-minute link and sealed in this browser with a key
 * from a separate offline passphrase (AES-GCM, PBKDF2-SHA256, 600,000 iterations). Nothing is uploaded.
 */
export function OfflineCopyDialog({ doc, onOpenChange, onLocked }: { doc: DocumentRow; onOpenChange: (o: boolean) => void; onLocked: () => void }) {
  const [hasPass, setHasPass] = useState<boolean | null>(null);
  const [explained, setExplained] = useState(true);
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void hasOfflinePassphrase().then((v) => alive && setHasPass(v));
    const t = setTimeout(() => setExplained(localStorage.getItem(SEEN_KEY) === "1"), 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);

  const creating = hasPass === false;
  const invalid = pass.length < OFFLINE_MIN_PASSPHRASE || (creating && pass !== again);

  const save = () =>
    start(async () => {
      const res = await getDocumentUrl(doc.id);
      if (!res.ok) {
        if (res.error === VAULT_LOCKED) return void onLocked();
        return void toast.error(res.error);
      }
      try {
        const key = await unlockOffline(pass);
        const file = await fetch(res.data.url, { cache: "no-store" });
        if (!file.ok) throw new Error("Could not fetch the file. Try again.");
        await saveOfflineCopy(key, { id: doc.id, type: doc.type, title: doc.title, name: res.data.name, mime: res.data.mime, bytes: await file.arrayBuffer() });
        localStorage.setItem(SEEN_KEY, "1");
        void warmOfflineViewer();
        void logDocumentAction(doc.id, "offline_saved");
        announceOfflineChange();
        toast.success("Saved on this device. Open it from Offline documents, even without a connection.");
        onOpenChange(false);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not save the copy.");
      }
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title="Save offline copy"
      description={doc.title}
      footer={
        offlineSupported() ? (
          <Button onClick={save} disabled={pending || hasPass === null || invalid}>
            {pending ? <Loader2 className="animate-spin" /> : <HardDriveDownload />} Save on this device
          </Button>
        ) : undefined
      }
    >
      <form
        className="flex flex-col gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && !pending) save();
        }}
      >
        {!offlineSupported() ? (
          <p className="text-sm text-muted">{"This browser can't keep encrypted copies."}</p>
        ) : (
          <>
            {!explained && (
              <div className="flex flex-col gap-1.5 rounded-xl bg-surface-2 p-3 text-sm">
                <p className="font-medium">How offline copies work</p>
                <ul className="list-disc space-y-1 pl-5 text-muted">
                  <li>The file is encrypted on this device with an offline passphrase and kept only in this browser.</li>
                  <li>The passphrase is separate from your PIN and password, and is never sent anywhere. If you forget it, remove the copies and save them again.</li>
                  <li>Open copies from Offline documents, even without a connection. Signing out removes them.</li>
                </ul>
              </div>
            )}
            <Field label={creating ? "New offline passphrase" : "Offline passphrase"} htmlFor="offline-pass" hint={creating ? `At least ${OFFLINE_MIN_PASSPHRASE} characters. It protects every copy on this device.` : undefined}>
              <Input id="offline-pass" type="password" autoComplete={creating ? "new-password" : "current-password"} value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
            </Field>
            {creating && (
              <Field label="Repeat passphrase" htmlFor="offline-again" error={again && pass !== again ? "Doesn't match" : undefined}>
                <Input id="offline-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
              </Field>
            )}
            <button type="submit" hidden />
          </>
        )}
      </form>
    </ResponsiveDialog>
  );
}
