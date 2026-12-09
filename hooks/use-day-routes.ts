"use client";
import { useEffect, useMemo, useState } from "react";
import type { Leg, RouteResult } from "@/lib/day-schedule";

const STORE = "atlas:routes:v2";
const TTL_MS = 30 * 86_400_000;
/** A leg the service couldn't answer is asked again after a day. */
const MISS_TTL_MS = 86_400_000;
const MAX_ENTRIES = 600;
type Stored = Record<string, { at: number; r: RouteResult | null }>;

let memo: Map<string, RouteResult | null> | null = null;
const inflight = new Set<string>();
/** Legs the service refused this session: asked again only after a reload. */
const refused = new Set<string>();
/** Calls made to /api/route this session, for checking that re-renders don't call again. */
export const routeCalls = { count: 0 };

function read(): Stored {
  try {
    return JSON.parse(window.localStorage.getItem(STORE) ?? "{}") as Stored;
  } catch {
    return {};
  }
}

function load() {
  if (memo) return memo;
  memo = new Map();
  const now = Date.now();
  for (const [k, v] of Object.entries(read())) if (now - v.at < (v.r ? TTL_MS : MISS_TTL_MS)) memo.set(k, v.r);
  return memo;
}

function save(entries: [string, RouteResult | null][]) {
  const cache = load();
  for (const [k, r] of entries) cache.set(k, r);
  try {
    const raw = read();
    for (const [k, r] of entries) raw[k] = { at: Date.now(), r };
    // Oldest out first when the store gets big.
    const keys = Object.keys(raw);
    if (keys.length > MAX_ENTRIES) for (const k of keys.sort((a, b) => raw[a]!.at - raw[b]!.at).slice(0, keys.length - MAX_ENTRIES)) delete raw[k];
    window.localStorage.setItem(STORE, JSON.stringify(raw));
  } catch {
    // Storage full or off: the answers still live for the session.
  }
}

/**
 * Walking and driving times for a day's legs. Cached per (from, to, mode) in this browser for a month, so
 * re-rendering or reopening a day asks nothing; legs that are new are asked for together, once the day has
 * stayed open for half a second.
 */
export function useDayRoutes(legs: Leg[]) {
  const key = useMemo(() => [...new Set(legs.map((l) => l.key))].sort().join("|"), [legs]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const cache = load();
    const seen = new Set<string>();
    const missing = legs.filter((l) => !cache.has(l.key) && !inflight.has(l.key) && !refused.has(l.key) && !seen.has(l.key) && seen.add(l.key));
    if (!missing.length) return;
    let alive = true;
    const t = setTimeout(async () => {
      for (let i = 0; i < missing.length; i += 25) {
        const batch = missing.slice(i, i + 25);
        batch.forEach((l) => inflight.add(l.key));
        try {
          routeCalls.count++;
          const res = await fetch("/api/route", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ legs: batch.map((l) => ({ from: [l.from.lat, l.from.lng], to: [l.to.lat, l.to.lng], mode: l.mode })) }),
          });
          if (res.ok) {
            const json = (await res.json()) as { results: (RouteResult | null)[]; failed?: boolean[]; error?: string };
            // Without a key, or when the service refused, nothing is stored: the day asks again next time it opens.
            batch.forEach((l, j) => (json.error || json.failed?.[j]) && refused.add(l.key));
            if (!json.error) save(batch.flatMap((l, j) => (json.failed?.[j] ? [] : [[l.key, json.results[j] ?? null] as [string, RouteResult | null]])));
          }
        } catch {
          // Asked again next time.
        } finally {
          batch.forEach((l) => inflight.delete(l.key));
        }
      }
      if (alive) setVersion((v) => v + 1);
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return useMemo(() => {
    void version;
    const out = new Map<string, RouteResult | null>();
    if (typeof window === "undefined") return out;
    const cache = load();
    for (const l of legs) if (cache.has(l.key)) out.set(l.key, cache.get(l.key)!);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
}
