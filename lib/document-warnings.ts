import { tr } from "@/lib/i18n";
/**
 * Warnings about documents, built once as a deduplicated list. Each warning has one key, made of the
 * document, the trip and the rule, so the same warning can never be shown twice. Pure: server, browser and tests.
 */
import { addMonths } from "date-fns";
import { fmtDate, fmtRange, isoDate, toDate } from "@/lib/dates";
import { latestPassport } from "@/lib/entry";
import { isDreamTrip } from "@/lib/map-status";

export type DocWarningRule = "passport_6m";

export type DocWarning = {
  key: string;
  docId: string;
  tripId: string;
  rule: DocWarningRule;
  /** Dream trips are someday plans: their warnings are notes, never alarms. */
  level: "danger" | "warning" | "info";
  dream: boolean;
  title: string;
  detail: string;
  /** The trip's dates, set only when another warning has the same title, so the two can be told apart. */
  subtitle: string | null;
  href: string;
};

type WarnDoc = { id: string; type: string; title: string; expiry_date: string | null; archived_at?: string | null };
type WarnTrip = { id: string; title: string; status: string; start_date: string | null; end_date: string | null };

export const warningKey = (docId: string, tripId: string, rule: DocWarningRule) => `${docId}|${tripId}|${rule}`;

/** Months of passport validity many countries ask for after a trip ends. A rule of thumb, not a country's rule. */
export const PASSPORT_MONTHS_AFTER_TRIP = 6;

/**
 * Only the passport that counts is checked: the one expiring last, as on the Entry tab. A renewed passport
 * replaces the old one, so an old passport left in the list can't raise a second warning for the same trip.
 */
export function documentWarnings(documents: WarnDoc[], trips: WarnTrip[], today: string): DocWarning[] {
  const passport = latestPassport(documents.filter((d) => !d.archived_at));
  const byKey = new Map<string, DocWarning>();
  if (passport?.expiry_date) {
    for (const t of trips) {
      if (!t.end_date || t.end_date < today || t.status === "completed") continue;
      const needed = isoDate(addMonths(toDate(t.end_date)!, PASSPORT_MONTHS_AFTER_TRIP));
      if (passport.expiry_date >= needed) continue;
      const dream = isDreamTrip(t);
      const key = warningKey(passport.id, t.id, "passport_6m");
      byKey.set(key, {
        key,
        docId: passport.id,
        tripId: t.id,
        rule: "passport_6m",
        level: dream ? "info" : "danger",
        dream,
        title: tr("dashboard.alerts.passportTooSoon", { document: passport.title, trip: t.title }),
        detail: tr("dashboard.alerts.passportTooSoonBody", { expiry: fmtDate(passport.expiry_date), end: fmtDate(t.end_date) }),
        subtitle: null,
        href: `/documents?open=${passport.id}`,
      });
    }
  }
  const list = [...byKey.values()];
  // Two trips with the same name are still two trips: their dates tell them apart.
  const titles = new Map<string, number>();
  for (const w of list) titles.set(w.title, (titles.get(w.title) ?? 0) + 1);
  for (const w of list) {
    if ((titles.get(w.title) ?? 0) < 2) continue;
    const t = trips.find((x) => x.id === w.tripId);
    w.subtitle = t ? fmtRange(t.start_date, t.end_date) || null : null;
  }
  const rank = { danger: 0, warning: 1, info: 2 } as const;
  return list.sort((a, b) => rank[a.level] - rank[b.level]);
}
