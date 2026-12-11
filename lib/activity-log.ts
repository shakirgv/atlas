import { tr } from "@/lib/i18n";
/** Settings → Activity: one list of sign-ins, security, documents, sharing and data events. Pure, for tests. */
export const ACTIVITY_CATEGORIES = ["sign_in", "security", "document", "share", "data", "cleanup", "sample"] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  get sign_in() { return tr("settings.activity.categories.sign_in"); },
  get security() { return tr("settings.activity.categories.security"); },
  get document() { return tr("settings.activity.categories.document"); },
  get share() { return tr("settings.activity.categories.share"); },
  get data() { return tr("settings.activity.categories.dataLabel"); },
  get cleanup() { return tr("settings.activity.categories.cleanupLabel"); },
  get sample() { return tr("settings.activity.categories.sample"); },
};

export type ActivityItem = { id: string; at: string; category: ActivityCategory; action: string; title: string | null; detail: string | null; newDevice: boolean; documentId?: string | null };

export type ActivityGroup = { key: string; first: ActivityItem; count: number; from: string; to: string };

/**
 * Folds runs of the same event (same kind, action and subject, one after another) into one line:
 * "Viewed · 8 times between 09:54 and 09:55". Items come newest first; a run stays together only while
 * nothing else happened in between.
 */
export function groupActivity(items: ActivityItem[]): ActivityGroup[] {
  const out: ActivityGroup[] = [];
  for (const item of items) {
    const key = `${item.category}|${item.action}|${item.title ?? ""}`;
    const last = out[out.length - 1];
    if (last && last.key === key && !item.newDevice) {
      last.count++;
      last.from = item.at;
      continue;
    }
    out.push({ key, first: item, count: 1, from: item.at, to: item.at });
  }
  return out;
}

export type ActivityFilter = { category?: ActivityCategory | "all"; action?: string | "all"; documentId?: string | "all"; from?: string | null; to?: string | null };

export function filterActivity(items: ActivityItem[], f: ActivityFilter) {
  return items.filter(
    (i) =>
      (!f.category || f.category === "all" || i.category === f.category) &&
      (!f.action || f.action === "all" || i.action === f.action) &&
      (!f.documentId || f.documentId === "all" || i.documentId === f.documentId) &&
      (!f.from || i.at.slice(0, 10) >= f.from) &&
      (!f.to || i.at.slice(0, 10) <= f.to),
  );
}

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV of the (ungrouped) items: time, kind, action, subject, detail, new device. No IP addresses exist to export. */
export function activityCsv(items: ActivityItem[]) {
  const header = ["time_utc", "category", "action", "subject", "detail", "new_device"];
  return [header.join(","), ...items.map((i) => [i.at, CATEGORY_LABEL[i.category], i.action, i.title, i.detail, i.newDevice ? "yes" : ""].map(cell).join(","))].join("\n");
}
