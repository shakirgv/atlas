"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/actions/auth";
import { endSession, listSessions, signOutOtherDevices, type SessionRow } from "@/actions/sessions";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

/** Settings → Sessions: every signed-in device, and signing them out. Single-account: sign-ups stay off. */
export function SessionsSection() {
  const t = useTranslations();
  const confirm = useConfirm();
  const [data, setData] = useState<{ sessions: SessionRow[]; migrationNeeded: boolean } | null>(null);
  const load = useCallback(() => void listSessions().then((r) => setData(r.ok ? r.data : { sessions: [], migrationNeeded: false })), []);
  useEffect(load, [load]);
  const others = data?.sessions.filter((s) => !s.current) ?? [];

  return (
    <SettingsSection id="sessions" icon={MonitorSmartphone} title={t("settings.sessions.title")} description="Where you're signed in. Atlas is a private, single-account app: sign-ups are disabled." status={data && !data.migrationNeeded ? <StatusChip>{t("settings.sessions.activeCount", { count: data.sessions.length })}</StatusChip> : null}>
      <SettingRow full label={t("settings.sessions.devices")} hint={t("settings.sessions.devicesHint")}>
        {!data ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : data.migrationNeeded ? (
          <EmptyState>{t("settings.sessions.migration")}</EmptyState>
        ) : data.sessions.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {s.label}
                    {s.current ? <StatusChip tone="ok">{t("settings.sessions.thisDevice")}</StatusChip> : null}
                    {s.country ? (
                      <span className="text-xs font-normal text-muted">
                        {countryFlag(s.country)} {countryName(s.country)}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted">
                    {t("settings.activity.events.signedIn")} {fmtDateTime(s.createdAt)} · last active {fmtDateTime(s.lastActiveAt)}
                  </div>
                </div>
                {!s.current ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!(await confirm({ title: t("settings.sessions.signOutDevice", { device: s.label }), description: t("settings.sessions.signOutDeviceBody"), confirmLabel: t("settings.sessions.signOut") }))) return;
                      const r = await endSession(s.id);
                      if (!r.ok) return void toast.error(r.error);
                      toast.success(t("settings.sessions.signedOut"));
                      load();
                    }}
                  >
                    {t("settings.sessions.signOut")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>{t("settings.sessions.none")}</EmptyState>
        )}
      </SettingRow>
      <SettingRow label={t("settings.sessions.signOutOthersLabel")} hint={t("settings.sessions.signOutOthersBody")}>
        <Button
          variant="secondary"
          size="sm"
          disabled={!others.length}
          onClick={async () => {
            if (!(await confirm({ title: t("settings.sessions.signOutOthersTitle"), description: t("settings.sessions.signOutOthersHint"), confirmLabel: t("settings.sessions.signOutOthers") }))) return;
            const r = await signOutOtherDevices();
            if (!r.ok) return void toast.error(r.error);
            toast.success(t("settings.sessions.othersSignedOut"));
            load();
          }}
        >
          {t("settings.sessions.signOutOthers")}
        </Button>
      </SettingRow>
      <SettingRow label={t("settings.sessions.signOut")} hint={t("settings.sessions.thisDeviceHint")}>
        <form action={signOut}>
          <Button type="submit" variant="secondary" size="sm">
            <LogOut /> {t("settings.sessions.signOut")}
          </Button>
        </form>
      </SettingRow>
    </SettingsSection>
  );
}
