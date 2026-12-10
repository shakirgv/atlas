"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Briefcase, CalendarDays, Copy, ExternalLink, Image as ImageIcon, Link2, Loader2, Map as MapIcon, Siren, Sparkles, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { extendShareLink, listAllShareLinks, revokeAllShareLinks, revokeShareLink, type ShareLink, type ShareLinkStatus, type ShareLinkType } from "@/actions/share-admin";
import { fmtDate } from "@/lib/dates";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Collapsible, DangerRow, EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

const TYPE_META: Record<ShareLinkType, { label: string; icon: LucideIcon }> = {
  trip: { label: "Trip story", icon: MapIcon },
  itinerary: { label: "Itinerary", icon: CalendarDays },
  packing: { label: "Packing list", icon: Briefcase },
  memories: { label: "Memories", icon: BookOpen },
  memory: { label: "Memory", icon: ImageIcon },
  recap: { label: "Stats / recap", icon: Sparkles },
  emergency: { label: "Emergency documents", icon: Siren },
};

const STATUS_TONE: Record<ShareLinkStatus, "ok" | "muted" | "danger"> = { active: "ok", expired: "muted", revoked: "danger" };

function LinkRow({ l, onChanged }: { l: ShareLink; onChanged: () => void }) {
  const confirm = useConfirm();
  const M = TYPE_META[l.type];
  const url = l.path && typeof window !== "undefined" ? `${window.location.origin}${l.path}` : null;
  const active = l.status === "active";
  const extend = async (days: 7 | 30 | 90 | null) => {
    const r = await extendShareLink(l.id, l.source, days);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.expiresAt ? `Extended until ${fmtDate(r.data.expiresAt)} ✓` : "Never expires ✓");
    onChanged();
  };
  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm", l.type === "emergency" && active && "bg-danger-soft/50")}>
      <M.icon className={cn("size-4 shrink-0", l.type === "emergency" ? "text-danger" : "text-accent")} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{l.title}</span>
          <span className="text-xs text-muted">{M.label}</span>
          <StatusChip tone={STATUS_TONE[l.status]}>{l.status === "active" ? "Active" : l.status === "expired" ? "Expired" : "Revoked"}</StatusChip>
        </div>
        <div className="text-xs text-muted">
          Created {fmtDate(l.createdAt)} · {l.expiresAt ? `${active ? "expires" : "expired"} ${fmtDate(l.expiresAt)}` : "never expires"} · {l.views} {l.views === 1 ? "view" : "views"}
          {l.lastViewedAt ? ` · last ${fmtDateTime(l.lastViewedAt)}` : ""}
        </div>
      </div>
      {active ? (
        <div className="flex items-center gap-1">
          {url ? (
            <>
              <Button variant="ghost" size="icon-sm" aria-label={`Copy the link to ${l.title}`} onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))}>
                <Copy />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Preview ${l.title} as a visitor`} asChild>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                </a>
              </Button>
            </>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm">
                Extend
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {l.source === "emergency" ? (
                <DropdownMenuItem onSelect={() => void extend(7)}>To the 7-day limit</DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem onSelect={() => void extend(7)}>7 days from now</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(30)}>30 days from now</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(90)}>90 days from now</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(null)}>Never expire</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger hover:bg-danger-soft"
            onClick={async () => {
              if (!(await confirm({ title: `Revoke ${l.title}?`, description: "The link stops working at once. Anyone who opens it sees a not-found page.", confirmLabel: "Revoke" }))) return;
              const r = await revokeShareLink(l.id, l.source);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Link revoked");
              onChanged();
            }}
          >
            Revoke
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** Settings → Share links: every link of every kind, filters, and the actions on each. */
export function ShareLinksSettings({ enabled }: { enabled: boolean }) {
  const confirm = useConfirm();
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [type, setType] = useState<ShareLinkType | "all">("all");
  const [status, setStatus] = useState<ShareLinkStatus | "all">("active");
  const load = useCallback(() => void listAllShareLinks().then((r) => setLinks(r.ok ? r.data : [])), []);
  useEffect(load, [load]);
  const shown = useMemo(() => (links ?? []).filter((l) => (type === "all" || l.type === type) && (status === "all" || l.status === status)), [links, type, status]);
  const activeCount = (links ?? []).filter((l) => l.status === "active").length;
  const emergency = (links ?? []).filter((l) => l.type === "emergency" && l.status === "active").length;

  return (
    <SettingsSection id="sharing" icon={Link2} title="Share links" description="Every link you've made: trips, itineraries, packing lists, memories, recaps and emergency document access." status={emergency ? <StatusChip tone="danger">{emergency} emergency active</StatusChip> : links ? <StatusChip tone={activeCount ? "ok" : "muted"}>{activeCount} active</StatusChip> : null}>
      {!enabled ? <EmptyState className="mb-3">Making new links needs SUPABASE_SERVICE_ROLE_KEY on the server. Existing links are listed below.</EmptyState> : null}
      <SettingRow full label="Filters">
        <div className="grid gap-2 sm:grid-cols-2">
          <NativeSelect aria-label="Link type" value={type} onChange={(e) => setType(e.target.value as ShareLinkType | "all")}>
            <option value="all">All types</option>
            {(Object.keys(TYPE_META) as ShareLinkType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_META[t].label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as ShareLinkStatus | "all")}>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
            <option value="all">Any status</option>
          </NativeSelect>
        </div>
      </SettingRow>
      <SettingRow full label="Links">
        {links === null ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : shown.length ? (
          <>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {shown.slice(0, 5).map((l) => (
                <LinkRow key={`${l.source}-${l.id}`} l={l} onChanged={load} />
              ))}
            </ul>
            {shown.length > 5 ? (
              <Collapsible id="share-links-more" title={`${shown.length - 5} more`} summary="older links">
                <ul className="divide-y divide-border">
                  {shown.slice(5).map((l) => (
                    <LinkRow key={`${l.source}-${l.id}`} l={l} onChanged={load} />
                  ))}
                </ul>
              </Collapsible>
            ) : null}
          </>
        ) : (
          <EmptyState>{status === "active" ? "No active share links." : "No links match these filters."}</EmptyState>
        )}
      </SettingRow>
      <DangerRow label="Revoke all links" hint="Every active link stops working at once, emergency links included.">
        <Button
          variant="ghost"
          size="sm"
          className="text-danger hover:bg-danger-soft"
          disabled={!activeCount}
          onClick={async () => {
            if (!(await confirm({ title: `Revoke all ${activeCount} active links?`, description: "Every share and emergency link stops working at once. This cannot be undone.", confirmLabel: "Revoke all" }))) return;
            const r = await revokeAllShareLinks();
            if (!r.ok) return void toast.error(r.error);
            toast.success(`${r.data.count} links revoked`);
            load();
          }}
        >
          Revoke all
        </Button>
      </DangerRow>
    </SettingsSection>
  );
}
