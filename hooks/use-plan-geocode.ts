"use client";
import { useEffect, useMemo, useState } from "react";
import type { GeoQuery, LatLng } from "@/lib/day-plan";

const STORE = "atlas:plan-geo:v1";
/** A place found (or not found) is asked again after this long. */
const TTL_MS = 30 * 86_400_000;
type Stored = Record<string, { at: number; p: LatLng | null }>;

let memo: Map<string, LatLng | null> | null = null;
const inflight = new Set<string>();

function load(): Map<string, LatLng | null> {
  if (memo) return memo;
  memo = new Map();
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE) ?? "{}") as Stored;
    const now = Date.now();
    for (const [k, v] of Object.entries(raw)) if (now - v.at < TTL_MS) memo.set(k, v.p);
  } catch {
    // A broken store starts over.
  }
  return memo;
}

function save(key: string, p: LatLng | null) {
  load().set(key, p);
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE) ?? "{}") as Stored;
    raw[key] = { at: Date.now(), p };
    window.localStorage.setItem(STORE, JSON.stringify(raw));
  } catch {
    // Storage full or off: the answer still lives for the session.
  }
}

async function lookup(q: GeoQuery): Promise<LatLng | null> {
  const sp = new URLSearchParams({ q: q.q, layer: "any", poi: "1" });
  if (q.near) {
    sp.set("lat", String(q.near.lat));
    sp.set("lng", String(q.near.lng));
  }
  const res = await fetch(`/api/geocode?${sp}`);
  if (!res.ok) throw new Error(String(res.status));
  const json = (await res.json()) as { results?: { lat: number; lng: number }[]; error?: string };
  if (json.error) throw new Error(json.error);
  const hit = json.results?.[0];
  return hit ? { lat: hit.lat, lng: hit.lng } : null;
}

/**
 * Airports, stations and hotel addresses the day map needs, looked up once and kept in this browser for a
 * month, so opening a day again asks the geocoder nothing. Three lookups at a time; a failed one is tried again
 * next time the day opens.
 */
export function usePlanGeocode(queries: GeoQuery[]) {
  const key = useMemo(() => queries.map((q) => q.key).sort().join("|"), [queries]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const cache = load();
    const missing = queries.filter((q) => !cache.has(q.key) && !inflight.has(q.key));
    if (!missing.length) return;
    let alive = true;
    const t = setTimeout(async () => {
      const queue = [...missing];
      const worker = async () => {
        for (let q = queue.shift(); q; q = queue.shift()) {
          inflight.add(q.key);
          try {
            save(q.key, await lookup(q));
          } catch {
            // Not stored: asked again later.
          } finally {
            inflight.delete(q.key);
          }
          if (alive) setVersion((v) => v + 1);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return useMemo(() => {
    void version;
    const cache = typeof window === "undefined" ? new Map<string, LatLng | null>() : load();
    const out = new Map<string, LatLng | null>();
    let pending = 0;
    for (const q of queries) {
      if (cache.has(q.key)) out.set(q.key, cache.get(q.key)!);
      else pending++;
    }
    return { geocoded: out, pending };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
}
