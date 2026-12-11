"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useState, useTransition } from "react";
import { Ban, Check, Copy, Loader2, Siren } from "lucide-react";
import { toast } from "sonner";
import { createEmergencyLink, listEmergencyLinks, revokeEmergencyLink, type EmergencyLinkView } from "@/actions/emergency";
import { fmtDate } from "@/lib/dates";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { normalizeDocumentType, type DocumentRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isDocumentLocked, type VaultState } from "@/lib/vault-mask";
import { canWatermarkOnServer } from "@/lib/watermark-text";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Field, Input } from "@/components/ui/input";
import { Checkbox, FilterChip } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

const EXPIRIES = [
  { hours: 24, get label() { return tr("documents.emergency.hours24"); } },
  { hours: 72, get label() { return tr("documents.emergency.days3"); } },
  { hours: 168, get label() { return tr("documents.emergency.days7"); } },
];

type Created = { url: string; code: string; expiresAt: string };

function CopyLine({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const t = useTranslations();
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-2 rounded-xl bg-surface-2 p-2">
        <span className={cn("min-w-0 flex-1 break-all text-sm", mono && "num text-xl tracking-[0.3em]")}>{value}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("documents.emergency.copy", { what: label.toLowerCase() })}
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            });
          }}
        >
          {done ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

/**
 * Emergency access: a link to chosen documents for someone you trust, with a separate 6-digit code,
 * for 24 hours, 3 days or 7 days. The link and code are shown once. Copies they open are watermarked.
 */
export function EmergencyDialog({ documents, vault, onOpenChange }: { documents: DocumentRow[]; vault: VaultState; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [links, setLinks] = useState<EmergencyLinkView[] | null>(null);
  // When the list was loaded: what counts as expired is judged against it.
  const [loadedAt, setLoadedAt] = useState(0);
  const [missing, setMissing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [hours, setHours] = useState(72);
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const [pending, start] = useTransition();

  const load = () =>
    void listEmergencyLinks().then((res) => {
      if (!res.ok) return void toast.error(res.error);
      setLinks(res.data.links);
      setLoadedAt(Date.now());
      setMissing(res.data.missing);
    });
  useEffect(load, []);

  const usable = documents.filter((d) => !d.archived_at && d.file_path && (isDocumentLocked(d, vault) || canWatermarkOnServer(d.mime_type)));
  const titleOf = (id: string) => documents.find((d) => d.id === id)?.title ?? t("documents.emergency.removedDocument");
  const anyLocked = picked.some((id) => {
    const d = documents.find((x) => x.id === id);
    return d ? isDocumentLocked(d, vault) : false;
  });

  const create = () =>
    start(async () => {
      const res = await createEmergencyLink({ documentIds: picked, hours, label: label.trim() || undefined });
      if (!res.ok) return void toast.error(res.error);
      setCreated({ url: `${window.location.origin}/emergency/${res.data.token}`, code: res.data.code, expiresAt: res.data.expiresAt });
      setPicked([]);
      setLabel("");
      load();
    });

  const revoke = async (l: EmergencyLinkView) => {
    if (!(await confirm({ title: t("documents.emergency.revokeTitle"), description: t("documents.emergency.revokeBody"), confirmLabel: t("documents.emergency.revokeAction") }))) return;
    start(async () => {
      const res = await revokeEmergencyLink(l.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("documents.emergency.revoked"));
      load();
    });
  };

  const active = (links ?? []).filter((l) => !l.revokedAt && new Date(l.expiresAt).getTime() > loadedAt);
  const past = (links ?? []).filter((l) => !active.includes(l));

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("documents.emergency.open")}
      description={t("documents.emergency.description")}
      className="max-w-2xl"
      footer={
        created ? (
          <Button onClick={() => setCreated(null)}>{t("documents.emergency.done")}</Button>
        ) : (
          <Button onClick={create} disabled={pending || !picked.length || anyLocked || missing}>
            {pending ? <Loader2 className="animate-spin" /> : <Siren />} {t("documents.emergency.create")}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        {missing && <p className="rounded-xl bg-planned-soft p-3 text-sm">{t("documents.emergency.migration")}</p>}
        {created ? (
          <div className="flex flex-col gap-3" data-testid="emergency-created">
            <p className="rounded-xl bg-visited-soft p-3 text-sm">{t("documents.emergency.copyOnce")}</p>
            <CopyLine label={t("documents.emergency.link")} value={created.url} />
            <CopyLine label={t("documents.emergency.code")} value={created.code} mono />
            <p className="text-xs text-muted">{tr("documents.emergency.worksUntil", { date: fmtDate(created.expiresAt) })}</p>
          </div>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("documents.emergency.documents")}</legend>
              {usable.length ? (
                <ul className="flex max-h-60 flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border">
                  {usable.map((d) => {
                    const m = DOCUMENT_TYPE_META[normalizeDocumentType(d.type)];
                    const locked = isDocumentLocked(d, vault);
                    return (
                      <li key={d.id}>
                        <label className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                          <Checkbox checked={picked.includes(d.id)} onCheckedChange={(v) => setPicked((p) => (v === true ? [...p, d.id] : p.filter((x) => x !== d.id)))} />
                          <m.icon className="size-4 shrink-0 text-accent" />
                          <span className="min-w-0 flex-1 truncate">{d.title}</span>
                          {locked && <span className="text-xs text-muted">{t("documents.emergency.unlockToShare")}</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t("documents.emergency.noFiles")}</p>
              )}
              {anyLocked && <p className="text-xs text-danger">{t("documents.emergency.unlockFirst")}</p>}
            </fieldset>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("documents.emergency.worksFor")}</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t("documents.emergency.worksFor")}>
                {EXPIRIES.map((e) => (
                  <FilterChip key={e.hours} active={hours === e.hours} onClick={() => setHours(e.hours)}>
                    {e.label}
                  </FilterChip>
                ))}
              </div>
            </div>
            <Field label={t("documents.emergency.name")} htmlFor="em-label" hint={t("documents.emergency.nameHint")}>
              <Input id="em-label" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder={t("documents.emergency.namePlaceholder")} />
            </Field>
          </>
        )}
        {links === null ? (
          <Loader2 className="mx-auto size-5 animate-spin text-muted" />
        ) : (
          links.length > 0 && (
            <section aria-label={t("documents.emergency.yourLinks")} className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="text-sm font-semibold">{t("documents.emergency.yourLinks")}</h3>
              <ul className="flex flex-col gap-2">
                {[...active, ...past].map((l) => {
                  const live = active.includes(l);
                  return (
                    <li key={l.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 text-sm", !live && "opacity-60")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{l.label || l.documentIds.map(titleOf).join(", ")}</p>
                        <p className="text-xs text-muted">
                          {[
                            l.revokedAt ? tr("documents.emergency.revokedOn", { date: fmtDate(l.revokedAt) }) : live ? tr("documents.emergency.until", { date: fmtDate(l.expiresAt) }) : tr("documents.emergency.expiredOn", { date: fmtDate(l.expiresAt) }),
                            tr("units.documents", { count: l.documentIds.length }),
                            l.accessCount ? tr("documents.emergency.openedTimes", { count: l.accessCount }) : tr("documents.emergency.notOpened"),
                          ].join(" · ")}
                        </p>
                      </div>
                      {live && (
                        <Button variant="ghost" size="sm" onClick={() => void revoke(l)} disabled={pending}>
                          <Ban /> {t("documents.emergency.revoke")}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )
        )}
      </div>
    </ResponsiveDialog>
  );
}
