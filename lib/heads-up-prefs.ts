import { tr } from "@/lib/i18n";
import type { Alert } from "@/lib/alerts";
import type { NotifyType, Prefs } from "@/lib/prefs";

/** The notification type an alert belongs to, from its id or kind; null when no setting covers it. */
export function alertType(a: Pick<Alert, "id" | "kind">): NotifyType | null {
  if (a.id.startsWith("pay-")) return "payment_due";
  if (a.id.startsWith("cancel-")) return "free_cancel";
  if (a.id.startsWith("checkin-")) return "checkin";
  if (a.id.startsWith("entry-") && a.id.endsWith("-apply_by")) return "visa_apply_by";
  if (a.id.startsWith("doc-")) return "document_expiry";
  if (a.kind === "budget") return "budget_over";
  if (a.kind === "packing") return "packing";
  if (a.id.startsWith("holiday-")) return "public_holidays";
  if (a.id.startsWith("event-")) return "event_reminders";
  return null;
}

/** Days since the last backup, or null when there has never been one. */
export function daysSince(iso: string | null | undefined, today: string) {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(iso)) / 86_400_000));
}

/** "Last backup N days ago" when the reminder is due (weekly: 7 days, monthly: 30). */
export function backupAlert(reminder: Prefs["backupReminder"], lastBackupAt: string | null | undefined, today: string): Alert | null {
  if (reminder === "off") return null;
  const days = daysSince(lastBackupAt, today);
  const every = reminder === "weekly" ? 7 : 30;
  if (days !== null && days < every) return null;
  return {
    id: "backup-due",
    level: "info",
    kind: "document",
    title: days === null ? tr("settings.backup.headsUpNever") : `Last backup ${days} ${days === 1 ? "day" : "days"} ago`,
    detail: tr("settings.backup.headsUpBody"),
    href: "/settings/data#backup",
    action: tr("settings.backup.backUpNow"),
  };
}

/** Drops the alerts whose type has Heads-up turned off in Settings → Notifications, and adds the backup reminder. */
export function applyHeadsUpPrefs(alerts: Alert[], prefs: Prefs, opts: { lastBackupAt?: string | null; today: string }): Alert[] {
  const kept = alerts.filter((a) => {
    const t = alertType(a);
    return !t || prefs.notify[t].headsUp !== false;
  });
  const backup = backupAlert(prefs.backupReminder, opts.lastBackupAt, opts.today);
  return backup ? [...kept, backup] : kept;
}
