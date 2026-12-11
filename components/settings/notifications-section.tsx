"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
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
  granted: { get text() { return tr("settings.notifications.statusGranted"); }, tone: "ok" },
  denied: { get text() { return tr("settings.notifications.statusDenied"); }, tone: "danger" },
  default: { get text() { return tr("settings.notifications.statusDefault"); }, tone: "warn" },
  unsupported: { get text() { return tr("settings.notifications.statusUnsupported"); }, tone: "muted" },
};

/** Settings → Notifications: this browser's permission, each reminder type, and quiet hours. */
export function NotificationsSection({ initial }: { initial: Prefs }) {
  const tx = useTranslations();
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
      toast.success(tx("settings.checkInNotifications.enabled"));
    }
  };
  const test = async () => {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const opts = { body: tx("settings.notificationsSection.howAtlasRemindersLookDevice"), tag: "atlas-test" };
    const title = tx("settings.notificationsSection.testTitle");
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  };

  const notify = (type: NotifyType, patch: Partial<Prefs["notify"][NotifyType]>) => {
    const before = prefs.notify[type];
    const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof typeof before]]));
    return save({ notify: { [type]: patch } }, { notify: { [type]: undo } });
  };
  /** Language practice is stored with the Language settings, where the reminder has always lived. */
  const savePractice = (patch: Partial<LanguageSettings>) => {
    if (!practice) return Promise.resolve({ ok: false, error: tx("settings.notificationsSection.languageSettingsArentLoaded") });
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
    <SettingsSection id="notifications" icon={Bell} title={tx("settings.notificationsTitle")} description={tx("settings.notificationsDescription")} status={<StatusChip tone={on && permission === "granted" ? "ok" : "muted"}>{on && permission === "granted" ? tx("common.on") : tx("common.off")}</StatusChip>}>
      <SettingsSubheading first>{tx("settings.notifications.thisBrowser")}</SettingsSubheading>
      <SettingRow
        id="s-permission"
        label={tx("settings.notifications.browserNotifications")}
        hint={
          permission === "denied"
            ? tx("settings.checkInNotifications.blocked")
            : permission === "unsupported"
              ? tx("settings.checkInNotifications.unsupported")
              : tx("settings.notifications.askedOnce")
        }
      >
        <StatusChip tone={status.tone}>{status.text}</StatusChip>
        {permission === "default" ? (
          <Button size="sm" onClick={() => void ask()}>
            <BellRing /> {tx("settings.notifications.allow")}
          </Button>
        ) : permission === "granted" ? (
          <>
            <Switch checked={on} onCheckedChange={(v) => (setOn(v), toast.success(tx("settings.saved"), { duration: 1800 }))} aria-label={tx("settings.checkInNotifications.checkInToggle")} />
            <Button size="sm" variant="secondary" onClick={() => void test()}>
              <Send /> {tx("settings.notifications.sendTest")}
            </Button>
          </>
        ) : null}
      </SettingRow>

      <SettingsSubheading>{tx("settings.notifications.types")}</SettingsSubheading>
      <div id="s-notify-types" className="scroll-mt-24">
        <div className="hidden grid-cols-[1fr_88px_88px] gap-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted sm:grid">
          <span />
          <span className="text-center">{tx("settings.notifications.notify")}</span>
          <span className="text-center">{tx("settings.notifications.headsUp")}</span>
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
                      <BlurField id={`s-lead-${t}`} inputMode="numeric" aria-label={tx("settings.notifications.daysBeforeAria", { type: meta.label })} value={String(pref.lead ?? 3)} className="w-[72px]" inputClassName="h-8 max-md:h-9" validate={(v) => (/^\d+$/.test(v) && Number(v) >= meta.timing!.min && Number(v) <= meta.timing!.max ? null : tx("settings.notificationsSection.days", { min: meta.timing!.min, max: meta.timing!.max }))} onCommit={(v) => commit({ notify: { [t]: { lead: Number(v) } } })} />
                      {tx("settings.notificationsSection.daysBefore")}
                    </label>
                  ) : null}
                  {notifyOn && meta.timing?.unit === "list" ? (
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      <BlurField
                        id={`s-leads-${t}`}
                        aria-label={tx("settings.notifications.daysListAria", { type: meta.label })}
                        value={(pref.leads ?? [90, 30, 7]).join(", ")}
                        className="w-[120px]"
                        inputClassName="h-8 max-md:h-9"
                        validate={(v) => {
                          const n = v.split(/[,\s]+/).filter(Boolean);
                          return n.length >= 1 && n.length <= 5 && n.every((x) => /^\d+$/.test(x) && Number(x) >= 1 && Number(x) <= 365) ? null : tx("settings.notificationsSection.up5Numbers1365");
                        }}
                        onCommit={(v) => commit({ notify: { [t]: { leads: [...new Set(v.split(/[,\s]+/).filter(Boolean).map(Number))].sort((a, b) => b - a) } } })}
                      />
                      {tx("settings.notificationsSection.daysBefore")}
                    </label>
                  ) : null}
                  {isPractice && practice?.reminder_on ? (
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      {tx("settings.notificationsSection.at")}
                      <BlurField id="s-practice-time" type="time" aria-label={tx("settings.notifications.practiceTime")} value={practice.reminder_time} className="w-[128px]" inputClassName="h-8 max-md:h-9" validate={(v) => (TIME.test(v) ? null : tx("validation.timeFormat"))} onCommit={(v) => savePractice({ reminder_time: v })} />
                    </label>
                  ) : null}
                </div>
                <label className="flex items-center justify-between gap-2 text-xs text-muted sm:justify-center">
                  <span className="sm:sr-only">{tx("settings.notifications.notify")}</span>
                  <Switch
                    checked={notifyOn}
                    disabled={isPractice && !practice}
                    aria-label={tx("settings.notifications.notifyAria", { type: meta.label })}
                    onCheckedChange={(v) => (isPractice ? void autosave(() => savePractice({ reminder_on: v }), () => void savePractice({ reminder_on: !v })) : void notify(t, { on: v }))}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs text-muted sm:justify-center">
                  <span className="sm:sr-only">{tx("settings.notifications.showInHeadsUp")}</span>
                  <Switch checked={pref.headsUp} aria-label={tx("settings.notifications.headsUpAria", { type: meta.label })} onCheckedChange={(v) => void notify(t, { headsUp: v })} />
                </label>
              </li>
            );
          })}
        </ul>
        {permission !== "granted" ? <EmptyState className="mt-2">{tx("settings.notifications.typesHint")}</EmptyState> : null}
      </div>

      <SettingsSubheading>{tx("settings.notifications.quietHours")}</SettingsSubheading>
      <SettingRow id="s-quiet-hours" label={tx("settings.notifications.quietHours")} hint={tx("settings.notifications.quietHoursHint")}>
        <div className="flex items-center gap-2">
          {prefs.quiet.on ? (
            <>
              <BlurField id="s-quiet-start" type="time" aria-label={tx("settings.notifications.quietStart")} value={prefs.quiet.start} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : tx("validation.timeFormat"))} onCommit={(v) => commit({ quiet: { start: v } })} />
              <span className="text-sm text-muted">–</span>
              <BlurField id="s-quiet-end" type="time" aria-label={tx("settings.notifications.quietEnd")} value={prefs.quiet.end} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : tx("validation.timeFormat"))} onCommit={(v) => commit({ quiet: { end: v } })} />
            </>
          ) : null}
          <Switch checked={prefs.quiet.on} onCheckedChange={(v) => void save({ quiet: { on: v } }, { quiet: { on: !v } })} aria-label={tx("settings.notifications.quietHours")} />
        </div>
      </SettingRow>
    </SettingsSection>
  );
}
