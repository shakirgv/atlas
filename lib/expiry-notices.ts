import { tr } from "@/lib/i18n";
import { daysUntil, fmtDate, toDate } from "@/lib/dates";


/** Browser notifications before a document expires: at these many days left, once each. */
export const EXPIRY_NOTICE_DAYS = [90, 30, 7] as const;

/** What the page hands the notifier: a sensitive document carries its kind as its name. */
export type ExpiryWatch = { id: string; name: string; expiry: string };

/**
 * The notice due today, if any: the nearest step reached (7, else 30, else 90). Its key includes the
 * expiry date, so a renewed document with a new date is announced again. Nothing once expired.
 */
export function expiryNotice(d: ExpiryWatch, today: string, steps: readonly number[] = EXPIRY_NOTICE_DAYS): { key: string; title: string; body: string } | null {
  const left = daysUntil(d.expiry, toDate(today)!);
  if (left === null || left < 0) return null;
  const step = [...steps].sort((a, b) => a - b).find((s) => left <= s);
  if (step === undefined) return null;
  return {
    key: `${d.id}:${d.expiry}:${step}`,
    title: left === 0 ? tr("dashboard.alerts.documentExpiresToday", { document: d.name }) : tr("lib.alerts.expires", { title: d.name, days: tr("units.days", { count: left }) }),
    body: tr("documents.notify.body", { date: fmtDate(d.expiry) }),
  };
}
