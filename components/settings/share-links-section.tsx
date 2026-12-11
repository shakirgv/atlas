"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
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
  trip: { get label() { return tr("settings.shareLinks.types.trip"); }, icon: MapIcon },
  itinerary: { get label() { return tr("settings.shareLinks.types.plan"); }, icon: CalendarDays },
  packing: { get label() { return tr("settings.shareLinks.types.packing"); }, icon: Briefcase },
  memories: { get label() { return tr("settings.shareLinks.types.memories"); }, icon: BookOpen },
  memory: { get label() { return tr("settings.shareLinks.types.memory"); }, icon: ImageIcon },
  recap: { get label() { return tr("settings.shareLinks.types.recap"); }, icon: Sparkles },
  emergency: { get label() { return tr("settings.shareLinks.types.emergency"); }, icon: Siren },
};

const STATUS_TONE: Record<ShareLinkStatus, "ok" | "muted" | "danger"> = { active: "ok", expired: "muted", revoked: "danger" };

function LinkRow({ l, onChanged }: { l: ShareLink; onChanged: () => void }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const M = TYPE_META[l.type];
  const url = l.path && typeof window !== "undefined" ? `${window.location.origin}${l.path}` : null;
  const active = l.status === "active";
  const extend = async (days: 7 | 30 | 90 | null) => {
    const r = await extendShareLink(l.id, l.source, days);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.expiresAt ? t("settings.shareLinksSection.extendedUntil", { date: fmtDate(r.data.expiresAt) }) : t("settings.shareLinksSection.neverExpires"));
    onChanged();
  };
  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm", l.type === "emergency" && active && "bg-danger-soft/50")}>
      <M.icon className={cn("size-4 shrink-0", l.type === "emergency" ? "text-danger" : "text-accent")} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{l.title}</span>
          <span className="text-xs text-muted">{M.label}</span>
          <StatusChip tone={STATUS_TONE[l.status]}>{l.status === "active" ? t("settings.shareLinks.active") : l.status === "expired" ? t("settings.shareLinks.expired") : t("settings.shareLinks.revoked")}</StatusChip>
        </div>
        <div className="text-xs text-muted">
          {t("trips.toolbar.sortCreated")} {fmtDate(l.createdAt)} · {l.expiresAt ? `${active ? "expires" : "expired"} ${fmtDate(l.expiresAt)}` : t("share.neverExpires")} · {l.views} {l.views === 1 ? "view" : "views"}
          {l.lastViewedAt ? ` · last ${fmtDateTime(l.lastViewedAt)}` : ""}
        </div>
      </div>
      {active ? (
        <div className="flex items-center gap-1">
          {url ? (
            <>
              <Button variant="ghost" size="icon-sm" aria-label={t("settings.shareLinks.copyLink", { title: l.title })} onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success(t("settings.shareLinks.linkCopied")))}>
                <Copy />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={t("settings.shareLinks.previewAs", { title: l.title })} asChild>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                </a>
              </Button>
            </>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm">
                {t("settings.shareLinks.extend")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {l.source === "emergency" ? (
                <DropdownMenuItem onSelect={() => void extend(7)}>{t("settings.shareLinks.toLimit")}</DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem onSelect={() => void extend(7)}>{t("settings.shareLinksSection.n7DaysFromNow")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(30)}>{t("settings.shareLinksSection.n30DaysFromNow")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(90)}>{t("settings.shareLinksSection.n90DaysFromNow")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void extend(null)}>{t("settings.shareLinks.neverExpire")}</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger hover:bg-danger-soft"
            onClick={async () => {
              if (!(await confirm({ title: t("settings.shareLinks.revokeTitle", { title: l.title }), description: t("settings.shareLinks.revokeBody"), confirmLabel: t("settings.shareLinks.revoke") }))) return;
              const r = await revokeShareLink(l.id, l.source);
              if (!r.ok) return void toast.error(r.error);
              toast.success(t("settings.shareLinks.linkRevoked"));
              onChanged();
            }}
          >
            {t("settings.shareLinks.revoke")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** Settings → Share links: every link of every kind, filters, and the actions on each. */
export function ShareLinksSettings({ enabled }: { enabled: boolean }) {
  const tx = useTranslations();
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
    <SettingsSection id="sharing" icon={Link2} title={tx("settings.shareLinksTitle")} description={tx("settings.shareLinksDescription")} status={emergency ? <StatusChip tone="danger">{tx("settings.shareLinksSection.emergencyActive", { emergency })}</StatusChip> : links ? <StatusChip tone={activeCount ? "ok" : "muted"}>{tx("settings.sessions.activeCount", { count: activeCount })}</StatusChip> : null}>
      {!enabled ? <EmptyState className="mb-3">{tx("settings.shareLinks.noServerKey")}</EmptyState> : null}
      <SettingRow full label={tx("settings.shareLinks.filters")}>
        <div className="grid gap-2 sm:grid-cols-2">
          <NativeSelect aria-label={tx("settings.shareLinks.linkType")} value={type} onChange={(e) => setType(e.target.value as ShareLinkType | "all")}>
            <option value="all">{tx("settings.shareLinks.allTypes")}</option>
            {(Object.keys(TYPE_META) as ShareLinkType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_META[t].label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={tx("settings.shareLinks.status")} value={status} onChange={(e) => setStatus(e.target.value as ShareLinkStatus | "all")}>
            <option value="active">{tx("settings.shareLinks.active")}</option>
            <option value="expired">{tx("settings.shareLinks.expired")}</option>
            <option value="revoked">{tx("settings.shareLinks.revoked")}</option>
            <option value="all">{tx("settings.shareLinks.anyStatus")}</option>
          </NativeSelect>
        </div>
      </SettingRow>
      <SettingRow full label={tx("settings.shareLinks.links")}>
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
              <Collapsible id="share-links-more" title={tx("settings.shareLinks.moreLinks", { count: shown.length - 5 })} summary={tx("settings.shareLinks.olderLinks")}>
                <ul className="divide-y divide-border">
                  {shown.slice(5).map((l) => (
                    <LinkRow key={`${l.source}-${l.id}`} l={l} onChanged={load} />
                  ))}
                </ul>
              </Collapsible>
            ) : null}
          </>
        ) : (
          <EmptyState>{status === "active" ? tx("settings.shareLinksSection.noActiveShareLinks") : tx("settings.shareLinksSection.noLinksMatchTheseFilters")}</EmptyState>
        )}
      </SettingRow>
      <DangerRow label={tx("settings.shareLinks.revokeAllLabel")} hint={tx("settings.shareLinks.revokeAllHint")}>
        <Button
          variant="ghost"
          size="sm"
          className="text-danger hover:bg-danger-soft"
          disabled={!activeCount}
          onClick={async () => {
            if (!(await confirm({ title: tx("settings.shareLinks.revokeAllTitle", { count: activeCount }), description: tx("settings.shareLinks.revokeAllBody"), confirmLabel: tx("settings.shareLinks.revokeAll") }))) return;
            const r = await revokeAllShareLinks();
            if (!r.ok) return void toast.error(r.error);
            toast.success(tx("settings.shareLinksSection.linksRevoked", { count: r.data.count }));
            load();
          }}
        >
          {tx("settings.shareLinks.revokeAll")}
        </Button>
      </DangerRow>
    </SettingsSection>
  );
}
