"use client";
import { syncReviews, type ReviewUpload } from "@/actions/language";
import type { Card, Phrase } from "./types";

/**
 * Flashcards work offline: the deck (phrases + card state) is cached on this device, and review results
 * are queued and uploaded later. The server keeps the newest review per card (last write wins).
 */
const DECK = (code: string) => `atlas-lang-deck-${code}`;
const QUEUE = "atlas-lang-review-queue";

export type CachedDeck = { phrases: Phrase[]; cards: Card[]; savedAt: string };

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function cacheDeck(code: string, deck: Omit<CachedDeck, "savedAt">) {
  try {
    localStorage.setItem(DECK(code), JSON.stringify({ ...deck, savedAt: new Date().toISOString() }));
  } catch {
    // Storage full or blocked: offline mode just isn't available.
  }
}

export const readDeck = (code: string) => readJson<CachedDeck>(DECK(code));

export const readQueue = () => readJson<ReviewUpload[]>(QUEUE) ?? [];

export function enqueue(r: ReviewUpload) {
  localStorage.setItem(QUEUE, JSON.stringify([...readQueue(), r]));
}

/** Applies queued (unsynced) reviews over server card state, so a reload offline shows the latest. */
export function withQueued(cards: Card[], queue = readQueue()): Card[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  for (const r of [...queue].sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))) {
    const c = byId.get(r.cardId);
    if (!c || (c.last_review_at && c.last_review_at >= r.reviewedAt)) continue;
    byId.set(c.id, { ...c, ease: r.state.ease, interval_days: r.state.intervalDays, reps: r.state.reps, lapses: r.state.lapses, due_at: r.state.dueAt, last_review_at: r.reviewedAt });
  }
  return [...byId.values()];
}

let flushing = false;

/** Uploads the queue. Returns how many are still waiting. */
export async function flushQueue(): Promise<number> {
  if (flushing || typeof navigator !== "undefined" && !navigator.onLine) return readQueue().length;
  const queue = readQueue();
  if (!queue.length) return 0;
  flushing = true;
  try {
    const res = await syncReviews(queue.slice(0, 500));
    if (res.ok) {
      const done = new Set(res.data.synced);
      localStorage.setItem(QUEUE, JSON.stringify(readQueue().filter((r) => !done.has(r.id))));
    }
  } catch {
    // Offline or server unreachable: keep the queue.
  } finally {
    flushing = false;
  }
  return readQueue().length;
}
