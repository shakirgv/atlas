"use client";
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
  const confirm = useConfirm();
  const [data, setData] = useState<{ sessions: SessionRow[]; migrationNeeded: boolean } | null>(null);
  const load = useCallback(() => void listSessions().then((r) => setData(r.ok ? r.data : { sessions: [], migrationNeeded: false })), []);
  useEffect(load, [load]);
  const others = data?.sessions.filter((s) => !s.current) ?? [];

  return (
    <SettingsSection id="sessions" icon={MonitorSmartphone} title="Sessions" description="Where you're signed in. Atlas is a private, single-account app: sign-ups are disabled." status={data && !data.migrationNeeded ? <StatusChip>{data.sessions.length} active</StatusChip> : null}>
      <SettingRow full label="Signed-in devices" hint="Location is the country only, and only for sign-ins since this list was added.">
        {!data ? (
          <Loader2 className="size-4 animate-spin text-muted" />
        ) : data.migrationNeeded ? (
          <EmptyState>The device list needs one SQL step: run supabase/migrations/028_settings.sql in the Supabase SQL editor.</EmptyState>
        ) : data.sessions.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {s.label}
                    {s.current ? <StatusChip tone="ok">This device</StatusChip> : null}
                    {s.country ? (
                      <span className="text-xs font-normal text-muted">
                        {countryFlag(s.country)} {countryName(s.country)}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted">
                    Signed in {fmtDateTime(s.createdAt)} · last active {fmtDateTime(s.lastActiveAt)}
                  </div>
                </div>
                {!s.current ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!(await confirm({ title: `Sign out ${s.label}?`, description: "That device has to sign in again. Its access stops at once.", confirmLabel: "Sign out" }))) return;
                      const r = await endSession(s.id);
                      if (!r.ok) return void toast.error(r.error);
                      toast.success("Signed out ✓");
                      load();
                    }}
                  >
                    Sign out
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>No sessions found.</EmptyState>
        )}
      </SettingRow>
      <SettingRow label="Sign out of all other devices" hint="Their sign-ins stop working at once, and the document PIN has to be entered again everywhere, here too.">
        <Button
          variant="secondary"
          size="sm"
          disabled={!others.length}
          onClick={async () => {
            if (!(await confirm({ title: "Sign out of all other devices?", description: "Every other device has to sign in again. The document PIN locks on all devices.", confirmLabel: "Sign out others" }))) return;
            const r = await signOutOtherDevices();
            if (!r.ok) return void toast.error(r.error);
            toast.success("Other devices signed out ✓");
            load();
          }}
        >
          Sign out others
        </Button>
      </SettingRow>
      <SettingRow label="Sign out" hint="Signing out also removes this device's offline document copies.">
        <form action={signOut}>
          <Button type="submit" variant="secondary" size="sm">
            <LogOut /> Sign out
          </Button>
        </form>
      </SettingRow>
    </SettingsSection>
  );
}
