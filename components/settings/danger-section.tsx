"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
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
  return parts.length ? parts.join(", ") : tr("settings.danger.nothingYet");
}

/**
 * Settings → Danger zone. Every delete here is checked again on the server: your password, plus a code
 * from your authenticator or a recovery code when two-factor is on. "Delete all my data" also asks you to
 * type DELETE and signs out every device.
 */
export function DangerSection({ mfaEnabled }: { mfaEnabled: boolean }) {
  const tx = useTranslations();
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
    toast.success(tx("settings.dangerSection.deleted", { count: r.data.count, target }));
  };

  const n = counts && target && target !== "all" ? counts[target] : null;
  const ready = password.length > 0 && (!mfaEnabled || code.trim().length >= 6) && (target !== "all" || typed === "DELETE");

  return (
    <SettingsSection id="danger" icon={TriangleAlert} title={tx("settings.danger.title")} description={tx("settings.danger.description")} danger>
      <DangerRow label={tx("settings.danger.memories")} hint={tx("settings.danger.memoriesHint")}>
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("memories")}>
          <Trash2 /> {tx("settings.danger.memoriesButton")}
        </Button>
      </DangerRow>
      <DangerRow label={tx("settings.danger.expenses")} hint={tx("settings.danger.expensesHint")}>
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("expenses")}>
          <Trash2 /> {tx("settings.danger.expensesButton")}
        </Button>
      </DangerRow>
      <DangerRow label={tx("settings.danger.documents")} hint={tx("settings.danger.documentsHint")}>
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" onClick={() => void open("documents")}>
          <Trash2 /> {tx("settings.danger.documentsButton")}
        </Button>
      </DangerRow>
      <DangerRow id="s-delete-all" label={tx("settings.danger.all")} hint={tx("settings.danger.allHint")}>
        <Button size="sm" variant="danger" onClick={() => void open("all")}>
          <Trash2 /> {tx("settings.danger.all")}
        </Button>
      </DangerRow>

      {target ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && close()}
          dismissible={!busy}
          title={target === "all" ? (step === 1 ? tx("settings.danger.allTitle") : tx("settings.danger.lastCheck")) : tx("cities.detail.deleteTitle", { city: KIND_TITLE[target] })}
          description={target === "all" ? (step === 1 ? tx("settings.danger.cantUndo") : tx("settings.danger.signsOutAll")) : tx("settings.danger.cantUndo")}
          footer={
            <>
              <Button variant="secondary" onClick={close} disabled={busy}>
                {tx("common.cancel")}
              </Button>
              {target === "all" && step === 1 ? (
                <Button variant="danger" onClick={() => setStep(2)}>
                  {tx("settings.danger.continue")}
                </Button>
              ) : (
                <Button variant="danger" onClick={() => void run()} disabled={!ready || busy}>
                  {busy ? <Loader2 className="animate-spin" /> : null} {target === "all" ? tx("settings.danger.deleteEverything") : tx("common.delete")}
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-3 pb-2 text-sm">
            {target === "all" && step === 1 ? (
              <>
                <p>{counts ? tx("settings.danger.youHave", { list: describe(counts) }) : <Loader2 className="size-4 animate-spin text-muted" />}</p>
                <p className="text-muted">{tx("settings.danger.backupFirst")}</p>
                <Button variant="secondary" size="sm" className="self-start" asChild>
                  <a href="/settings/data#backup" onClick={() => setTarget(null)}>
                    <Archive /> {tx("settings.danger.makeBackup")}
                  </a>
                </Button>
              </>
            ) : (
              <>
                {target !== "all" ? <p>{n === null ? <Loader2 className="size-4 animate-spin text-muted" /> : n ? tx("settings.dangerSection.willDeleted", { toLocaleString: n.toLocaleString(), target }) : tx("settings.dangerSection.haveNo", { target })}</p> : null}
                <div className="flex flex-col gap-1">
                  <label htmlFor="danger-password" className="font-medium">
                    {tx("settings.danger.password")}
                  </label>
                  <Input id="danger-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {mfaEnabled ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="danger-code" className="font-medium">
                      {tx("settings.danger.code")}
                    </label>
                    <Input id="danger-code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={tx("settings.danger.codePlaceholder")} />
                  </div>
                ) : null}
                {target === "all" ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="danger-typed" className="font-medium">
                      {tx("settings.danger.typeDelete")}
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
