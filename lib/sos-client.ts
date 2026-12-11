import { tr } from "@/lib/i18n";
/**
 * The SOS page in the browser: its data from /api/sos with the last good copy kept in the Cache API for use
 * offline, the page itself kept by the service worker, the nearby-help list cached per stay, and checklist
 * ticks made offline waiting for the connection. Browser only.
 */
import type { NearbyResult } from "@/lib/geocode";
import { offlineJsonSavedAt, removeOfflineJson, warmStaticPage } from "@/lib/offline-vault";
import { SOS_VERSION, type SosData } from "@/lib/sos";

export const SOS_PATH = "/sos";
/** The service worker's cache for the SOS page and its data (see public/sw.js). */
export const SOS_CACHE = "atlas-sos-v1";
const DATA_KEY = "/api/sos";
/** The name of the sealed copy of insurance and the medical card in the offline vault. */
export const SOS_PRIVATE_NAME = "sos-private";
const WARMED_AT = "atlas-sos-warmed-at";
/** Opening the app online refreshes the offline copy at most this often. */
const WARM_EVERY_MS = 30 * 60_000;

/** Today's date on this device, YYYY-MM-DD. */
export function deviceToday(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function cachedData(): Promise<SosData | null> {
  if (typeof caches === "undefined") return null;
  try {
    const hit = await (await caches.open(SOS_CACHE)).match(DATA_KEY);
    if (!hit) return null;
    const data = (await hit.json()) as SosData;
    return data.version === SOS_VERSION ? data : null;
  } catch {
    return null;
  }
}

/**
 * The page's data: fresh from the server when online (and kept for later), else the last copy on this
 * device. `offline` says which one it is.
 */
export async function loadSos(today: string): Promise<{ data: SosData | null; offline: boolean; error: string | null }> {
  try {
    const res = await fetch(`${DATA_KEY}?today=${today}`, { cache: "no-store", credentials: "same-origin" });
    if (res.status === 401) return { data: await cachedData(), offline: true, error: "signed_out" };
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as SosData;
    if (typeof caches !== "undefined") {
      try {
        await (await caches.open(SOS_CACHE)).put(DATA_KEY, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } }));
      } catch {
        // Storage full or blocked: the page just won't be ready offline.
      }
    }
    return { data, offline: false, error: null };
  } catch {
    return { data: await cachedData(), offline: true, error: null };
  }
}

/** When the offline copy was made, or null when there is none. */
export async function sosCachedAt(): Promise<string | null> {
  return (await cachedData())?.generatedAt ?? null;
}

/**
 * Keeps the SOS page ready offline: the page, its scripts and the data. Run when the app opens online,
 * at most every 30 minutes.
 */
export async function warmSos(force = false) {
  if (typeof window === "undefined" || !navigator.onLine) return;
  const last = Number(localStorage.getItem(WARMED_AT) ?? 0);
  if (!force && Date.now() - last < WARM_EVERY_MS) return;
  localStorage.setItem(WARMED_AT, String(Date.now()));
  await Promise.all([warmStaticPage(SOS_PATH, SOS_CACHE), loadSos(deviceToday())]);
}

/** On sign-out: the SOS copies go with everything else. */
export async function clearSosCache() {
  try {
    localStorage.removeItem(WARMED_AT);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith("atlas-sos-")) localStorage.removeItem(k);
    }
  } catch {
    // Storage blocked.
  }
  if (typeof caches !== "undefined") await caches.delete(SOS_CACHE).catch(() => undefined);
  await removeOfflineJson(SOS_PRIVATE_NAME).catch(() => undefined);
}

export const privateSavedAt = () => offlineJsonSavedAt(SOS_PRIVATE_NAME);

/* ------------------------------------------------------------ nearby help */

export type NearbyLists = Record<"hospital" | "pharmacy" | "police", NearbyResult[]>;
export type NearbyCache = { at: string; origin: "location" | "stay"; label: string; results: NearbyLists };
const NEARBY = (stayId: string) => `atlas-sos-nearby-${stayId}`;

export async function fetchNearby(lat: number, lng: number): Promise<NearbyLists> {
  const res = await fetch(`/api/sos/nearby?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, { cache: "no-store", credentials: "same-origin" });
  const json = (await res.json()) as { results?: NearbyLists; error?: string };
  if (!res.ok || !json.results) throw new Error(json.error ?? tr("sos.nearby.failed"));
  return json.results;
}

/** The list around a stay, kept for offline use. Never around my own position. */
export function readNearby(stayId: string): NearbyCache | null {
  try {
    const raw = localStorage.getItem(NEARBY(stayId));
    return raw ? (JSON.parse(raw) as NearbyCache) : null;
  } catch {
    return null;
  }
}

export function writeNearby(stayId: string, value: NearbyCache) {
  try {
    localStorage.setItem(NEARBY(stayId), JSON.stringify(value));
  } catch {
    // Storage full: it just won't be there offline.
  }
}

export async function reverseAddress(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`/api/sos/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return null;
    return ((await res.json()) as { address: string | null }).address;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ checklist */

const PENDING = (tripId: string) => `atlas-sos-checklist-${tripId}`;

/** Ticks made while the save failed (offline), applied over the server's copy until they are sent. */
export function pendingChecklist(tripId: string): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(PENDING(tripId));
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : null;
  } catch {
    return null;
  }
}

export function setPendingChecklist(tripId: string, state: Record<string, boolean> | null) {
  try {
    if (state) localStorage.setItem(PENDING(tripId), JSON.stringify(state));
    else localStorage.removeItem(PENDING(tripId));
  } catch {
    // Storage blocked.
  }
}

/* ------------------------------------------------------------ high contrast */

export const CONTRAST_KEY = "atlas-sos-contrast";
