import { tr } from "@/lib/i18n";
/** Pure helpers of the Visas & entry table and its bulk bar. Browser, server and tests. */
import { entryDisplayStatus, ENTRY_STATUS_META, passportWarningOf, REQUIREMENT_META, type EntryDisplayStatus, type EntryRow } from "@/lib/entry";

import type { EntryBulkPatch } from "@/lib/validation";
import { compareText } from "@/lib/format";

export type EntrySort = "route" | "country" | "status" | "verified";
export type EntryTrip = { id: string; title: string; dream: boolean; start: string | null; end: string | null };

const STATUS_RANK: Record<EntryDisplayStatus, number> = { attention: 0, rejected: 1, to_apply: 2, not_checked: 3, applied: 4, approved: 5, not_needed: 6, ready: 7 };
/** One banner per trip whose passport problem touches its countries, instead of a chip on every row. */
export function passportBanners(rows: EntryRow[]) {
  const byTrip = new Map<string, { title: string; label: string; hit: number; total: number }>();
  for (const r of rows) {
    const key = r.tripId || r.tripTitle;
    const entry = byTrip.get(key) ?? { title: r.tripTitle, label: "", hit: 0, total: 0 };
    entry.total++;
    const w = passportWarningOf(r);
    if (w) {
      entry.hit++;
      entry.label ||= w.label;
    }
    byTrip.set(key, entry);
  }
  return [...byTrip.entries()]
    .filter(([, v]) => v.hit > 0)
    .map(([key, v]) => {
      const before = /before|during/i.test(v.label);
      const all = v.hit === v.total && v.total > 1;
      const text = before ? tr(all ? "entry.table.passportBeforeEndAll" : "entry.table.passportBeforeEnd", { trip: v.title, count: v.hit }) : tr(all ? "entry.table.passportRuleAll" : "entry.table.passportRule", { trip: v.title, count: v.hit });
      return { key, text };
    });
}

/** Sorts a copy. "Route" is trip by trip in date order, then each trip's countries in route order. */
export function sortEntryRows(rows: EntryRow[], sort: EntrySort, trips: EntryTrip[]) {
  const tripStart = new Map(trips.map((t) => [t.id, t.start ?? "9999"]));
  const list = [...rows];
  const byRoute = (a: EntryRow, b: EntryRow) => (tripStart.get(a.tripId) ?? "9999").localeCompare(tripStart.get(b.tripId) ?? "9999") || a.tripId.localeCompare(b.tripId) || a.order - b.order || (a.arrive ?? "9999").localeCompare(b.arrive ?? "9999");
  if (sort === "route") return list.sort(byRoute);
  if (sort === "country") return list.sort((a, b) => compareText(a.name, b.name) || byRoute(a, b));
  if (sort === "status") return list.sort((a, b) => STATUS_RANK[entryDisplayStatus(a)] - STATUS_RANK[entryDisplayStatus(b)] || byRoute(a, b));
  // Never verified first: those are the ones to check.
  return list.sort((a, b) => (a.lastVerified ?? "").localeCompare(b.lastVerified ?? "") || byRoute(a, b));
}

/** What the change says, in words, for the confirmation. */
export function describeBulk(p: EntryBulkPatch) {
  const parts: string[] = [];
  if (p.requirement_type) parts.push(tr("entry.bulk.changeRequirement", { value: REQUIREMENT_META[p.requirement_type].label }));
  if (p.allowed_stay_days) parts.push(tr("entry.bulk.changeStay", { days: Number(p.allowed_stay_days) }));
  if (p.status) parts.push(tr("entry.bulk.changeStatus", { value: ENTRY_STATUS_META[p.status].label }));
  if (p.official_url) parts.push(tr("entry.bulk.changeSource", { url: p.official_url }));
  if (p.verify) parts.push(tr("entry.bulk.changeVerified"));
  return parts;
}

