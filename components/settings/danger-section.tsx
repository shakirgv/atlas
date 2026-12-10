"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Loader2, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { dataCounts, deleteAllData, deleteAllOfKind, type DataCounts, type DeleteKind } from "@/actions/data-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DangerRow, SettingsSection } from "./ui";

type Target = "all" | DeleteKind;
const KIND_TITLE: Record<DeleteKind, string> = { memories: "every memory", expenses: "every expense", documents: "every document" };

function describe(c: DataCounts) {
  const parts = (
    [
      [c.trips, "trip", "trips"],
      [c.countries, "country", "countries"],
      [c.cities, "city", "cities"],
      [c.places, "place", "places"],
      [c.bookings, "booking", "bookings"],
      [c.expenses, "expense", "expenses"],
      [c.memories, "memory", "memories"],
      [c.documents, "document", "documents"],
      [c.photos, "photo", "photos"],
    ] as const
  )
    .filter(([n]) => n)
    .map(([n, one, many]) => `${n.toLocaleString()} ${n === 1 ? one : many}`);
  return parts.length ? parts.join(", ") : "nothing yet";
}

/**
 * Settings → Danger zone. Every delete here is checked again on the server: your password, plus a code
 * from your authenticator or a recovery code when two-factor is on. "Delete all my data" also asks you to
 * type DELETE and signs out every device.
 */
export function DangerSection({ mfaEnabled }: { mfaEnabled: boolean }) {
  const router = useRouter();
  const [target, setTarget] = useState<Target | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [counts, setCounts] = useState<DataCounts | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async (t: Target) => {
    setTarget(t);
    setStep(1);
    setPassword("");
    setCode("");
    setTyped("");
    setError(null);
    setCounts(null);
    const r = await dataCounts();
    if (r.ok) setCounts(r.data);
  };
  const close = () => !busy && setTarget(null);

  const run = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    if (target === "all") {
      const r = await deleteAllData({ password, code, confirm: typed });
      if (!r.ok) {
        setBusy(false);
        return setError(r.error);
      }
      // Every session is gone: start over at sign-in.
      router.replace("/login");
      router.refresh();
      return;
    }
    const r = await deleteAllOfKind(target, { password, code });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setTarget(null);
    toast.success(`Deleted ${r.data.count} ${target}`);
  };

  const n = counts && target && target !== "all" ? counts[target] : null;
  const ready = password.length > 0 && (!mfaEnabled || code.trim().length >= 6) && (target !== "all" || typed === "DELETE");

  return (
    <SettingsSection id="danger" icon={TriangleAlert} title="Danger zone" description="Deletes that can't be undone. Make a backup first." danger>
      <DangerRow label="Delete all memories" hint="Every memory with its photos and share links.">
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("memories")}>
          <Trash2 /> Delete memories
        </Button>
      </DangerRow>
      <DangerRow label="Delete all expenses" hint="Every expense with its receipts. Budgets stay.">
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("expenses")}>
          <Trash2 /> Delete expenses
        </Button>
      </DangerRow>
      <DangerRow label="Delete all documents" hint="Every document with its files and versions.">
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("documents")}>
          <Trash2 /> Delete documents
        </Button>
      </DangerRow>
      <DangerRow id="s-delete-all" label="Delete all my data" hint="Everything in Atlas: trips, places, expenses, memories, documents, files, settings and logs. Your sign-in (email, password and authenticator) stays, so you can start over empty.">
        <Button size="sm" variant="danger" onClick={() => void open("all")}>
          <Trash2 /> Delete all my data
        </Button>
      </DangerRow>

      {target ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && close()}
          dismissible={!busy}
          title={target === "all" ? (step === 1 ? "Delete all your data?" : "Last check") : `Delete ${KIND_TITLE[target]}?`}
          description={target === "all" ? (step === 1 ? "This can't be undone." : "After this, every device is signed out.") : "This can't be undone."}
          footer={
            <>
              <Button variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              {target === "all" && step === 1 ? (
                <Button variant="danger" onClick={() => setStep(2)}>
                  Continue
                </Button>
              ) : (
                <Button variant="danger" onClick={() => void run()} disabled={!ready || busy}>
                  {busy ? <Loader2 className="animate-spin" /> : null} {target === "all" ? "Delete everything" : "Delete"}
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-3 pb-2 text-sm">
            {target === "all" && step === 1 ? (
              <>
                <p>{counts ? `You have ${describe(counts)}. All of it, with every file, setting and log, will be deleted.` : <Loader2 className="size-4 animate-spin text-muted" />}</p>
                <p className="text-muted">Make a backup first if you might want any of it back.</p>
                <Button variant="secondary" size="sm" className="self-start" asChild>
                  <a href="/settings/data#backup" onClick={() => setTarget(null)}>
                    <Archive /> Make a backup first
                  </a>
                </Button>
              </>
            ) : (
              <>
                {target !== "all" ? <p>{n === null ? <Loader2 className="size-4 animate-spin text-muted" /> : n ? `${n.toLocaleString()} ${target} will be deleted.` : `You have no ${target}.`}</p> : null}
                <div className="flex flex-col gap-1">
                  <label htmlFor="danger-password" className="font-medium">
                    Password
                  </label>
                  <Input id="danger-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {mfaEnabled ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="danger-code" className="font-medium">
                      Authenticator code or recovery code
                    </label>
                    <Input id="danger-code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456 or XXXX-XXXX-XXXX" />
                  </div>
                ) : null}
                {target === "all" ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="danger-typed" className="font-medium">
                      Type DELETE to confirm
                    </label>
                    <Input id="danger-typed" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                  </div>
                ) : null}
                {error ? (
                  <p role="alert" className="text-danger">
                    {error}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}
