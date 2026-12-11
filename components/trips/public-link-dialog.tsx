"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { getPlanLink, setPlanLink } from "@/actions/shares";
import { SharingOff } from "@/components/share/share-dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

/** Turns the trip's public page on and off, and replaces its address. */
export function PublicLinkDialog({ tripId, title, enabled, onOpenChange }: { tripId: string; title: string; enabled: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [token, setToken] = useState<string | null | undefined>(enabled ? undefined : null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!enabled) return;
    void getPlanLink(tripId).then((res) => {
      if (!res.ok) toast.error(res.error);
      setToken(res.ok ? (res.data?.token ?? null) : null);
    });
  }, [enabled, tripId]);

  const change = (mode: "on" | "off" | "new") =>
    start(async () => {
      const res = await setPlanLink(tripId, mode);
      if (!res.ok) return void toast.error(res.error);
      setToken(res.data?.token ?? null);
      toast.success(mode === "off" ? t("trips.publicLink.turnedOff") : mode === "new" ? t("trips.publicLink.replaced") : t("trips.publicLink.turnedOn"));
    });

  const url = token ? `${window.location.origin}/share/${token}` : "";

  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} title={t("trips.hero.shareLink")} description={title}>
      <div className="flex flex-col gap-4 pb-2">
        {!enabled ? (
          <SharingOff />
        ) : (
          <>
            <p className="text-xs text-muted">
              {t("trips.publicLink.description")}
            </p>
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
              {t("trips.publicLink.publicPage")}
              {token === undefined ? <Loader2 className="size-4 animate-spin text-muted" /> : <Switch checked={Boolean(token)} disabled={pending} onCheckedChange={(on) => change(on ? "on" : "off")} aria-label={t("trips.publicLink.publicPage")} />}
            </label>
            {token ? (
              <div className="flex flex-col gap-2 rounded-xl bg-visited-soft p-3">
                <p className="select-all break-all font-mono text-xs">{url}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(url);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? <Check /> : <Copy />} {copied ? t("common.copied") : t("common.copyLink")}
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <a href={`/share/${token}?preview=1`} target="_blank" rel="noopener noreferrer">
                      <ExternalLink /> {t("trips.publicLink.preview")}
                    </a>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={async () => {
                      if (await confirm({ title: t("trips.publicLink.confirmTitle"), description: t("trips.publicLink.confirmBody"), confirmLabel: t("trips.publicLink.newLink") })) change("new");
                    }}
                  >
                    <RefreshCw /> {t("trips.publicLink.newLink")}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
