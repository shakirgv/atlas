"use client";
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
    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy. Select the link and copy it by hand.");
  }
}

function ShareDialog({ onClose, shopping }: { onClose: () => void; shopping?: boolean }) {
  const { data, run, pending } = usePacking();
  const share = data.share;
  const [opts, setOpts] = useState<PackingShareConfig>(share?.config ?? { group: "category", weights: false, list: shopping ? "shopping" : "all" });
  const save = (mode: "on" | "off" | "new", next = opts) =>
    run(async () => {
      const res = await setPackingLink(data.trip.id, mode, next);
      if (res.ok && res.data.token && mode !== "on") await copy(res.data.token);
      return res;
    }, mode === "off" ? "Link turned off: it no longer opens" : mode === "new" ? "New link made. The old one no longer opens." : undefined);
  const change = (p: Partial<PackingShareConfig>) => {
    const next = { ...opts, ...p };
    setOpts(next);
    if (share) save("on", next);
  };
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title="Share the packing list" description="A read-only page anyone with the link can open. It never shows bookings or documents.">
      <div className="flex flex-col gap-4">
        <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
          <span>
            Link is {share ? "on" : "off"}
            <span className="block text-xs text-muted">{share ? "Turn it off and the link stops working at once." : "Turn it on to make a link."}</span>
          </span>
          <Switch checked={Boolean(share)} disabled={pending} onCheckedChange={(v) => save(v ? "new" : "off")} aria-label="Share link on" />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Show</span>
          <Segmented size="sm" value={opts.list} onChange={(v) => change({ list: v })} options={[{ value: "all", label: "Whole list" }, { value: "shopping", label: "Shopping list" }]} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Group by</span>
          <Segmented size="sm" value={opts.group} onChange={(v) => change({ group: v })} options={[{ value: "category", label: "Category" }, { value: "bag", label: "Bag" }]} />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          Include weights
          <Switch checked={opts.weights} onCheckedChange={(v) => change({ weights: v })} aria-label="Include weights" />
        </label>
        {share && (
          <div className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <code className="truncate text-xs">{linkFor(share.token)}</code>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => copy(share.token)}>
                <Copy /> Copy link
              </Button>
              <Button size="sm" variant="secondary" asChild>
                <a href={`/share/${share.token}?preview=1`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Open
                </a>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => save("new")} disabled={pending}>
                <RefreshCw /> New link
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
          aria-label={`Share link ${on ? "on" : "off"}. Change sharing`}
        >
          <Link2 className="size-3" aria-hidden /> Share: {on ? "On" : "Off"}
        </button>
      ) : on ? (
        <div className="inline-flex">
          <Button variant="secondary" size="sm" className="rounded-r-none" onClick={() => copy(data.share!.token)}>
            <Check /> Copy link
          </Button>
          <Button variant="secondary" size="sm" className="rounded-l-none border-l-0 px-2" onClick={() => setOpen(true)} aria-label="Sharing options">
            <Share2 />
          </Button>
        </div>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Share2 /> Share list
        </Button>
      )}
      {open && <ShareDialog shopping={shopping} onClose={() => setOpen(false)} />}
    </>
  );
}
