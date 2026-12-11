import { tr } from "@/lib/i18n";
/**
 * Spaced repetition: a small SM-2 variant with four ratings (Anki-style).
 *
 * - Again (1): the card lapses. It comes back in 10 minutes, ease drops by 0.2.
 * - Hard (2): interval × 1.2, ease drops by 0.15.
 * - Good (3): interval × ease.
 * - Easy (4): interval × ease × 1.3, ease rises by 0.15.
 * New cards graduate at 1 day (Good) or 4 days (Easy). Ease never goes below 1.3.
 * Pure functions; no clock is read here, the caller passes `now`.
 */

export type Rating = 1 | 2 | 3 | 4;
export const RATING_LABEL: Record<Rating, string> = { get 1() { return tr("language.grades.again"); }, get 2() { return tr("language.grades.hard"); }, get 3() { return tr("language.grades.good"); }, get 4() { return tr("language.grades.easy"); } };

export type SrsState = {
  ease: number;
  /** Days. Fractions are used for short learning steps. */
  intervalDays: number;
  reps: number;
  lapses: number;
  dueAt: string;
  lastReviewAt: string | null;
};

export const MIN_EASE = 1.3;
export const START_EASE = 2.5;
const MINUTE = 1 / (24 * 60);
export const AGAIN_DELAY_DAYS = 10 * MINUTE;
const MAX_INTERVAL_DAYS = 3650;

export function newState(now: Date): SrsState {
  return { ease: START_EASE, intervalDays: 0, reps: 0, lapses: 0, dueAt: now.toISOString(), lastReviewAt: null };
}

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

export function review(s: SrsState, rating: Rating, now: Date): SrsState {
  let { ease, intervalDays, reps, lapses } = s;
  if (rating === 1) {
    lapses += reps > 0 ? 1 : 0;
    reps = 0;
    ease = Math.max(MIN_EASE, ease - 0.2);
    intervalDays = AGAIN_DELAY_DAYS;
  } else if (reps === 0) {
    // Learning: first successful answer.
    intervalDays = rating === 2 ? 0.5 : rating === 3 ? 1 : 4;
    if (rating === 2) ease = Math.max(MIN_EASE, ease - 0.15);
    if (rating === 4) ease += 0.15;
    reps = 1;
  } else {
    const base = Math.max(intervalDays, 1);
    if (rating === 2) {
      intervalDays = base * 1.2;
      ease = Math.max(MIN_EASE, ease - 0.15);
    } else if (rating === 3) {
      intervalDays = reps === 1 ? Math.max(base * ease, 3) : base * ease;
    } else {
      intervalDays = (reps === 1 ? Math.max(base * ease, 3) : base * ease) * 1.3;
      ease += 0.15;
    }
    reps += 1;
  }
  intervalDays = Math.min(MAX_INTERVAL_DAYS, round(intervalDays));
  return {
    ease: round(ease, 2),
    intervalDays,
    reps,
    lapses,
    dueAt: new Date(now.getTime() + intervalDays * 86_400_000).toISOString(),
    lastReviewAt: now.toISOString(),
  };
}

/** The time until the card is due again, for the rating buttons ("10m", "1d", "3w"). */
export function previewInterval(s: SrsState, rating: Rating, now: Date) {
  const next = review(s, rating, now);
  return formatInterval(next.intervalDays);
}

export function formatInterval(days: number) {
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 24 * 60))}m`;
  if (days < 1) return `${Math.round(days * 24)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${Math.round((days / 365) * 10) / 10}y`;
}

export function isDue(s: Pick<SrsState, "dueAt">, now: Date) {
  return new Date(s.dueAt).getTime() <= now.getTime();
}

export type QueueCard = { id: string; reps: number; dueAt: string; lastReviewAt: string | null };

/**
 * The day's session: cards due now (oldest first), then new cards up to the daily limit, minus the new
 * cards already started today.
 */
export function buildQueue<T extends QueueCard>(cards: T[], now: Date, opts: { newPerDay: number; newStartedToday: number }): T[] {
  const due = cards.filter((c) => c.lastReviewAt && isDue(c, now)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const fresh = cards.filter((c) => !c.lastReviewAt).slice(0, Math.max(0, opts.newPerDay - opts.newStartedToday));
  return [...due, ...fresh];
}

/**
 * Merge a queued offline review into the stored card state: last write wins by review time. A review
 * older than the stored last review is ignored (it was already superseded on another device).
 */
export function shouldApply(stored: { lastReviewAt: string | null }, reviewedAt: string) {
  return !stored.lastReviewAt || new Date(reviewedAt).getTime() > new Date(stored.lastReviewAt).getTime();
}
