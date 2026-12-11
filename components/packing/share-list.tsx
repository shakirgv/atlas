"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { Check, Copy, ExternalLink, Link2, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { setPackingLink } from "@/actions/shares";
import type { PackingShareConfig } from "@/lib/packing-share";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Segmented, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { usePacking } from "./store";

const linkFor = (token: string) => `${window.location.origin}/share/${token}`;

async function copy(token: string) {
  try {
    await navigator.clipboard.writeText(linkFor(token));
    toast.success(tr("packing.share.copied"));
  } catch {
    toast.error(tr("packing.share.copyFailed"));
  }
}

function ShareDialog({ onClose, shopping }: { onClose: () => void; shopping?: boolean }) {
  const t = useTranslations();
  const { data, run, pending } = usePacking();
  const share = data.share;
  const [opts, setOpts] = useState<PackingShareConfig>(share?.config ?? { group: "category", weights: false, list: shopping ? "shopping" : "all" });
  const save = (mode: "on" | "off" | "new", next = opts) =>
    run(async () => {
      const res = await setPackingLink(data.trip.id, mode, next);
      if (res.ok && res.data.token && mode !== "on") await copy(res.data.token);
      return res;
    }, mode === "off" ? tr("packing.toasts.linkOff") : mode === "new" ? tr("packing.toasts.linkNew") : undefined);
  const change = (p: Partial<PackingShareConfig>) => {
    const next = { ...opts, ...p };
    setOpts(next);
    if (share) save("on", next);
  };
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={t("packing.share.title")} description={t("packing.share.description")}>
      <div className="flex flex-col gap-4">
        <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
          <span>
            {t("packing.share.linkIs", { status: share ? "on" : "off" })}
            <span className="block text-xs text-muted">{share ? t("packing.shareList.turnOffLinkStopsWorking") : t("packing.shareList.turnMakeLink")}</span>
          </span>
          <Switch checked={Boolean(share)} disabled={pending} onCheckedChange={(v) => save(v ? "new" : "off")} aria-label={t("packing.share.on")} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">{t("packing.share.show")}</span>
          <Segmented size="sm" value={opts.list} onChange={(v) => change({ list: v })} options={[{ value: "all", label: t("packing.print.whole") }, { value: "shopping", label: t("packing.views.shopping") }]} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">{t("packing.toolbar.groupBy")}</span>
          <Segmented size="sm" value={opts.group} onChange={(v) => change({ group: v })} options={[{ value: "category", label: t("packing.category") }, { value: "bag", label: t("packing.details.bag") }]} />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t("packing.print.weights")}
          <Switch checked={opts.weights} onCheckedChange={(v) => change({ weights: v })} aria-label={t("packing.print.weights")} />
        </label>
        {share && (
          <div className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <code className="truncate text-xs">{linkFor(share.token)}</code>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => copy(share.token)}>
                <Copy /> {t("packing.share.copy")}
              </Button>
              <Button size="sm" variant="secondary" asChild>
                <a href={`/share/${share.token}?preview=1`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> {t("packing.share.open")}
                </a>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => save("new")} disabled={pending}>
                <RefreshCw /> {t("packing.share.newLink")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}

/** "Share list", or (variant "status") the On/Off pill in the page header. */
export function ShareListButton({ variant, shopping }: { variant?: "status"; shopping?: boolean }) {
  const t = useTranslations();
  const { data } = usePacking();
  const [open, setOpen] = useState(false);
  const on = Boolean(data.share);
  return (
    <>
      {variant === "status" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", on ? "bg-visited-soft text-ink" : "bg-surface-2 text-muted")}
          aria-label={t("packing.share.status", { status: on ? "on" : "off" })}
        >
          <Link2 className="size-3" aria-hidden /> {t("packing.share.chip", { status: on ? "on" : "off" })}
        </button>
      ) : on ? (
        <div className="inline-flex">
          <Button variant="secondary" size="sm" className="rounded-r-none" onClick={() => copy(data.share!.token)}>
            <Check /> {t("packing.share.copy")}
          </Button>
          <Button variant="secondary" size="sm" className="rounded-l-none border-s-0 px-2" onClick={() => setOpen(true)} aria-label={t("packing.share.options")}>
            <Share2 />
          </Button>
        </div>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Share2 /> {t("packing.share.button")}
        </Button>
      )}
      {open && <ShareDialog shopping={shopping} onClose={() => setOpen(false)} />}
    </>
  );
}
