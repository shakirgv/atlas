"use client";
import { useEffect, useState } from "react";
import { Bell, BellRing, Send } from "lucide-react";
import { toast } from "sonner";
import { languageSettingsState, saveLanguageSettings } from "@/actions/language";
import type { LanguageSettings } from "@/lib/language/types";
import { NOTIFY_META, NOTIFY_TYPES, type NotifyType, type Prefs } from "@/lib/prefs";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/misc";
import { autosave, BlurField, EmptyState, SettingRow, SettingsSection, SettingsSubheading, StatusChip } from "./ui";
import { usePrefs } from "./use-prefs";

type Permission = NotificationPermission | "unsupported";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const PERMISSION_LABEL: Record<Permission, { text: string; tone: "ok" | "warn" | "danger" | "muted" }> = {
  granted: { text: "Allowed", tone: "ok" },
  denied: { text: "Blocked", tone: "danger" },
  default: { text: "Not asked yet", tone: "warn" },
  unsupported: { text: "Not supported", tone: "muted" },
};

/** Settings → Notifications: this browser's permission, each reminder type, and quiet hours. */
export function NotificationsSection({ initial }: { initial: Prefs }) {
  const { prefs, save, commit } = usePrefs(initial);
  const [on, setOn] = useCheckInNotifications();
  const [permission, setPermission] = useState<Permission>("default");
  const [practice, setPractice] = useState<LanguageSettings | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission), 0);
    void languageSettingsState().then((r) => r.ok && !r.data.migrationNeeded && setPractice(r.data.settings));
    return () => clearTimeout(t);
  }, []);

  const ask = async () => {
    if (typeof Notification === "undefined") return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      setOn(true);
      toast.success("Notifications are on for this browser ✓");
    }
  };
  const test = async () => {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const opts = { body: "This is how Atlas reminders look on this device.", tag: "atlas-test" };
    if (reg) await reg.showNotification("Atlas test notification", opts);
    else new Notification("Atlas test notification", opts);
  };

  const notify = (type: NotifyType, patch: Partial<Prefs["notify"][NotifyType]>) => {
    const before = prefs.notify[type];
    const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof typeof before]]));
    return save({ notify: { [type]: patch } }, { notify: { [type]: undo } });
  };
  /** Language practice is stored with the Language settings, where the reminder has always lived. */
  const savePractice = (patch: Partial<LanguageSettings>) => {
    if (!practice) return Promise.resolve({ ok: false, error: "Language settings aren't loaded" });
    const before = practice;
    const next = { ...practice, ...patch };
    setPractice(next);
    return saveLanguageSettings(next).then((r) => {
      if (!r.ok) setPractice(before);
      return r;
    });
  };
  const status = PERMISSION_LABEL[permission];

  return (
    <SettingsSection id="notifications" icon={Bell} title="Notifications" description="Reminders this browser shows while Atlas is open or installed. No push server is involved." status={<StatusChip tone={on && permission === "granted" ? "ok" : "muted"}>{on && permission === "granted" ? "On" : "Off"}</StatusChip>}>
      <SettingsSubheading first>This browser</SettingsSubheading>
      <SettingRow
        id="s-permission"
        label="Browser notifications"
        hint={
          permission === "denied"
            ? "Blocked for Atlas. Click the lock or site icon next to the address, set Notifications to Allow, then reload."
            : permission === "unsupported"
              ? "This browser can't show notifications."
              : "Asked once per browser. Each device decides for itself."
        }
      >
        <StatusChip tone={status.tone}>{status.text}</StatusChip>
        {permission === "default" ? (
          <Button size="sm" onClick={() => void ask()}>
            <BellRing /> Allow
          </Button>
        ) : permission === "granted" ? (
          <>
            <Switch checked={on} onCheckedChange={(v) => (setOn(v), toast.success("Saved ✓", { duration: 1800 }))} aria-label="Show notifications in this browser" />
            <Button size="sm" variant="secondary" onClick={() => void test()}>
              <Send /> Send test
            </Button>
          </>
        ) : null}
      </SettingRow>

      <SettingsSubheading>Types</SettingsSubheading>
      <div id="s-notify-types" className="scroll-mt-24">
        <div className="hidden grid-cols-[1fr_88px_88px] gap-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted sm:grid">
          <span />
          <span className="text-center">Notify</span>
          <span className="text-center">Heads-up</span>
        </div>
        <ul className="divide-y divide-border">
          {NOTIFY_TYPES.map((t) => {
            const meta = NOTIFY_META[t];
            const pref = prefs.notify[t];
            const isPractice = t === "language_practice";
            const notifyOn = isPractice ? Boolean(practice?.reminder_on) : pref.on;
            return (
              <li key={t} className="grid gap-2 py-3 sm:grid-cols-[1fr_88px_88px] sm:items-center sm:gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{meta.label}</div>
                  <div className="text-xs text-muted">{meta.hint}</div>
                  {notifyOn && meta.timing?.unit === "days" ? (
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      <BlurField id={`s-lead-${t}`} inputMode="numeric" aria-label={`${meta.label}: days before`} value={String(pref.lead ?? 3)} className="w-[72px]" inputClassName="h-8 max-md:h-9" validate={(v) => (/^\d+$/.test(v) && Number(v) >= meta.timing!.min && Number(v) <= meta.timing!.max ? null : `${meta.timing!.min}–${meta.timing!.max} days`)} onCommit={(v) => commit({ notify: { [t]: { lead: Number(v) } } })} />
                      days before
                    </label>
                  ) : null}
                  {notifyOn && meta.timing?.unit === "list" ? (
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      <BlurField
                        id={`s-leads-${t}`}
                        aria-label={`${meta.label}: days before, separated by commas`}
                        value={(pref.leads ?? [90, 30, 7]).join(", ")}
                        className="w-[120px]"
                        inputClassName="h-8 max-md:h-9"
                        validate={(v) => {
                          const n = v.split(/[,\s]+/).filter(Boolean);
                          return n.length >= 1 && n.length <= 5 && n.every((x) => /^\d+$/.test(x) && Number(x) >= 1 && Number(x) <= 365) ? null : "Up to 5 numbers, 1–365";
                        }}
                        onCommit={(v) => commit({ notify: { [t]: { leads: [...new Set(v.split(/[,\s]+/).filter(Boolean).map(Number))].sort((a, b) => b - a) } } })}
                      />
                      days before
                    </label>
                  ) : null}
                  {isPractice && practice?.reminder_on ? (
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      at
                      <BlurField id="s-practice-time" type="time" aria-label="Practice reminder time" value={practice.reminder_time} className="w-[110px]" inputClassName="h-8 max-md:h-9" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => savePractice({ reminder_time: v })} />
                    </label>
                  ) : null}
                </div>
                <label className="flex items-center justify-between gap-2 text-xs text-muted sm:justify-center">
                  <span className="sm:sr-only">Notify</span>
                  <Switch
                    checked={notifyOn}
                    disabled={isPractice && !practice}
                    aria-label={`${meta.label}: browser notification`}
                    onCheckedChange={(v) => (isPractice ? void autosave(() => savePractice({ reminder_on: v }), () => void savePractice({ reminder_on: !v })) : void notify(t, { on: v }))}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs text-muted sm:justify-center">
                  <span className="sm:sr-only">Show in Heads-up</span>
                  <Switch checked={pref.headsUp} aria-label={`${meta.label}: show in Heads-up`} onCheckedChange={(v) => void notify(t, { headsUp: v })} />
                </label>
              </li>
            );
          })}
        </ul>
        {permission !== "granted" ? <EmptyState className="mt-2">Types take effect in this browser once notifications are allowed above. Heads-up switches work everywhere.</EmptyState> : null}
      </div>

      <SettingsSubheading>Quiet hours</SettingsSubheading>
      <SettingRow id="s-quiet-hours" label="Quiet hours" hint="No notifications in this window, in the local time of the trip city you're in, otherwise at home.">
        <div className="flex items-center gap-2">
          {prefs.quiet.on ? (
            <>
              <BlurField id="s-quiet-start" type="time" aria-label="Quiet hours start" value={prefs.quiet.start} className="w-[110px]" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => commit({ quiet: { start: v } })} />
              <span className="text-sm text-muted">–</span>
              <BlurField id="s-quiet-end" type="time" aria-label="Quiet hours end" value={prefs.quiet.end} className="w-[110px]" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => commit({ quiet: { end: v } })} />
            </>
          ) : null}
          <Switch checked={prefs.quiet.on} onCheckedChange={(v) => void save({ quiet: { on: v } }, { quiet: { on: !v } })} aria-label="Quiet hours" />
        </div>
      </SettingRow>
    </SettingsSection>
  );
}
