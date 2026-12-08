/** Pure helpers for learning: answer checks, streaks, trip goals, reminders. */

/** Lowercase, ё→е, й kept, punctuation and extra spaces removed, Latin accents stripped. */
export function normalizeAnswer(s: string) {
  return s
    .toLowerCase()
    .replaceAll("ё", "е")
    .normalize("NFD")
    // Strip combining marks except the breve of й (U+0306), which is a different letter.
    .replace(/(?!̆)[̀-ͯ]/g, "")
    .normalize("NFC")
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lenient typing check: case, punctuation, ё/е and accents don't count. */
export function answersMatch(typed: string, ...expected: (string | null | undefined)[]) {
  const t = normalizeAnswer(typed);
  if (!t) return false;
  return expected.some((e) => e != null && normalizeAnswer(e) === t);
}

const dayKey = (iso: string, tz?: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** Distinct local days (YYYY-MM-DD) with at least one review. */
export function reviewDays(reviewedAt: string[], tz?: string) {
  return [...new Set(reviewedAt.map((r) => dayKey(r, tz)))].sort();
}

/** Consecutive days up to today (or yesterday, so the streak survives until tonight's session). */
export function streak(days: string[], today: string) {
  const set = new Set(days);
  const prev = (d: string) => {
    const dt = new Date(`${d}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
  };
  let cur = set.has(today) ? today : prev(today);
  let n = 0;
  while (set.has(cur)) {
    n += 1;
    cur = prev(cur);
  }
  return n;
}

export type GoalPlan = {
  target: number;
  learned: number;
  remaining: number;
  daysLeft: number;
  perDay: number;
  /** Phrases that should be learned by today on an even pace from the start. */
  expectedByNow: number;
  status: "done" | "on_track" | "behind";
};

/**
 * Daily plan for a trip goal: remaining phrases spread over the days left, at least 3 a day.
 * On track = learned ≥ what an even pace from the goal start would have reached by today.
 */
export function goalPlan(a: { target: number; learned: number; today: string; startedOn: string; departure: string }): GoalPlan {
  const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  const remaining = Math.max(0, a.target - a.learned);
  const daysLeft = Math.max(0, days(a.today, a.departure));
  const perDay = remaining === 0 ? 0 : Math.max(3, Math.ceil(remaining / Math.max(1, daysLeft)));
  const total = Math.max(1, days(a.startedOn, a.departure));
  const elapsed = Math.min(total, Math.max(0, days(a.startedOn, a.today)));
  const expectedByNow = Math.min(a.target, Math.floor((a.target * elapsed) / total));
  const status = remaining === 0 ? "done" : a.learned >= expectedByNow ? "on_track" : "behind";
  return { target: a.target, learned: a.learned, remaining, daysLeft, perDay, expectedByNow, status };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
};

/** Inside quiet hours (which may wrap past midnight)? */
export function inQuietHours(nowHHMM: string, start: string | null, end: string | null) {
  if (!start || !end || start === end) return false;
  const n = toMin(nowHHMM);
  const s = toMin(start);
  const e = toMin(end);
  return s < e ? n >= s && n < e : n >= s || n < e;
}

/** Should the daily practice reminder fire now? Once a day, at or after the set time, only with cards due. */
export function reminderDue(a: { nowHHMM: string; reminderTime: string; due: number; firedToday: boolean; quietStart: string | null; quietEnd: string | null }) {
  if (a.firedToday || a.due <= 0) return false;
  if (toMin(a.nowHHMM) < toMin(a.reminderTime)) return false;
  return !inQuietHours(a.nowHHMM, a.quietStart, a.quietEnd);
}
