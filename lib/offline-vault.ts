import { tr } from "@/lib/i18n";
/**
 * Encrypted offline copies of documents, kept in this browser's IndexedDB.
 *
 * - The key comes from a separate offline passphrase (not the PIN, not the account password) through
 *   PBKDF2-SHA256 with 600,000 iterations and a random salt, and is never stored or exported.
 * - Each file and its details (title, file name, type of file) are sealed with AES-GCM under a fresh IV.
 *   Only the document id, its kind and the save date are readable without the passphrase.
 * - A forgotten passphrase can't be recovered: the copies can only be removed and saved again.
 * Nothing here is sent anywhere.
 */

const DB_NAME = "atlas-offline";
const DOCS = "docs";
const META = "meta";
export const OFFLINE_ITERATIONS = 600_000;
export const OFFLINE_MIN_PASSPHRASE = 8;
const CHECK = "atlas-offline-ok";

type Sealed = { iv: Uint8Array; data: ArrayBuffer };
type Verifier = { key: "verifier"; salt: Uint8Array; iterations: number } & Sealed;
type DocRecord = { id: string; type: string; savedAt: string } & Sealed;
/** Sealed JSON kept next to the passphrase check, such as the SOS page's private sections. */
type JsonRecord = { key: string; savedAt: string } & Sealed;
const JSON_PREFIX = "json:";
export type OfflineCopy = { id: string; type: string; savedAt: string };
export type OpenedCopy = { title: string; name: string | null; mime: string | null; bytes: ArrayBuffer };

export const offlineSupported = () => typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && Boolean(crypto.subtle);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DOCS)) db.createObjectStore(DOCS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function seal(key: CryptoKey, plain: ArrayBuffer | Uint8Array): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain as BufferSource) };
}

const unseal = (key: CryptoKey, s: Sealed) => crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv as BufferSource }, key, s.data);

export async function hasOfflinePassphrase() {
  if (!offlineSupported()) return false;
  return Boolean(await run<Verifier | undefined>(META, "readonly", (s) => s.get("verifier")));
}

/** Sets the passphrase the first time; after that, checks it. Throws on a wrong one. */
export async function unlockOffline(passphrase: string): Promise<CryptoKey> {
  if (passphrase.length < OFFLINE_MIN_PASSPHRASE) throw new Error(tr("documents.offline.tooShort", { min: OFFLINE_MIN_PASSPHRASE }));
  const existing = await run<Verifier | undefined>(META, "readonly", (s) => s.get("verifier"));
  if (existing) {
    const key = await deriveKey(passphrase, existing.salt, existing.iterations);
    try {
      await unseal(key, existing);
    } catch {
      throw new Error(tr("documents.offline.wrongPassphrase"));
    }
    return key;
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, OFFLINE_ITERATIONS);
  const verifier: Verifier = { key: "verifier", salt, iterations: OFFLINE_ITERATIONS, ...(await seal(key, new TextEncoder().encode(CHECK))) };
  await run(META, "readwrite", (s) => s.put(verifier));
  return key;
}

/**
 * A new offline passphrase. With copies saved, each is opened with the current passphrase and sealed
 * again under the new one, so nothing has to be downloaded again. Throws on a wrong current passphrase.
 */
export async function changeOfflinePassphrase(current: string | null, next: string) {
  if (next.length < OFFLINE_MIN_PASSPHRASE) throw new Error(tr("documents.offline.tooShort", { min: OFFLINE_MIN_PASSPHRASE }));
  const existing = await run<Verifier | undefined>(META, "readonly", (s) => s.get("verifier"));
  if (!existing) return void (await unlockOffline(next));
  if (!current) throw new Error(tr("lib.offlineVault.enterCurrentPassphrase"));
  const oldKey = await unlockOffline(current);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const newKey = await deriveKey(next, salt, OFFLINE_ITERATIONS);
  const docs = await run<DocRecord[]>(DOCS, "readonly", (s) => s.getAll());
  const resealed: DocRecord[] = [];
  for (const d of docs) resealed.push({ id: d.id, type: d.type, savedAt: d.savedAt, ...(await seal(newKey, await unseal(oldKey, d))) });
  for (const r of resealed) await run(DOCS, "readwrite", (s) => s.put(r));
  const metas = await run<(JsonRecord | Verifier)[]>(META, "readonly", (s) => s.getAll());
  for (const m of metas) {
    if (!m.key.startsWith(JSON_PREFIX)) continue;
    const j = m as JsonRecord;
    const again: JsonRecord = { key: j.key, savedAt: j.savedAt, ...(await seal(newKey, await unseal(oldKey, j))) };
    await run(META, "readwrite", (s) => s.put(again));
  }
  const verifier: Verifier = { key: "verifier", salt, iterations: OFFLINE_ITERATIONS, ...(await seal(newKey, new TextEncoder().encode(CHECK))) };
  await run(META, "readwrite", (s) => s.put(verifier));
}

/** Rough strength of a passphrase, 0–4, for the meter: length first, then variety. Pure. */
export function passphraseStrength(p: string): 0 | 1 | 2 | 3 | 4 {
  if (p.length < OFFLINE_MIN_PASSPHRASE) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const score = (p.length >= 12 ? 2 : 1) + (p.length >= 16 ? 1 : 0) + (kinds >= 3 ? 1 : 0);
  return Math.min(4, score) as 1 | 2 | 3 | 4;
}

export async function saveOfflineCopy(key: CryptoKey, doc: { id: string; type: string; title: string; name: string | null; mime: string | null; bytes: ArrayBuffer }) {
  const details = new TextEncoder().encode(JSON.stringify({ title: doc.title, name: doc.name, mime: doc.mime }));
  // Details length (4 bytes), details, then the file: one sealed blob.
  const plain = new Uint8Array(4 + details.length + doc.bytes.byteLength);
  new DataView(plain.buffer).setUint32(0, details.length);
  plain.set(details, 4);
  plain.set(new Uint8Array(doc.bytes), 4 + details.length);
  const record: DocRecord = { id: doc.id, type: doc.type, savedAt: new Date().toISOString(), ...(await seal(key, plain)) };
  await run(DOCS, "readwrite", (s) => s.put(record));
}

export async function openOfflineCopy(key: CryptoKey, id: string): Promise<OpenedCopy> {
  const rec = await run<DocRecord | undefined>(DOCS, "readonly", (s) => s.get(id));
  if (!rec) throw new Error(tr("documents.offline.gone"));
  const plain = new Uint8Array(await unseal(key, rec));
  const len = new DataView(plain.buffer).getUint32(0);
  const details = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + len))) as Omit<OpenedCopy, "bytes">;
  return { ...details, bytes: plain.slice(4 + len).buffer };
}

/** Seals a JSON value under the offline key, replacing any earlier one with the same name. */
export async function saveOfflineJson(key: CryptoKey, name: string, value: unknown) {
  const record: JsonRecord = { key: JSON_PREFIX + name, savedAt: new Date().toISOString(), ...(await seal(key, new TextEncoder().encode(JSON.stringify(value)))) };
  await run(META, "readwrite", (s) => s.put(record));
}

/** When a sealed JSON value was saved, readable without the passphrase; null when there is none. */
export async function offlineJsonSavedAt(name: string): Promise<string | null> {
  if (!offlineSupported()) return null;
  try {
    const rec = await run<JsonRecord | undefined>(META, "readonly", (s) => s.get(JSON_PREFIX + name));
    return rec?.savedAt ?? null;
  } catch {
    return null;
  }
}

/** Opens a sealed JSON value; throws on a wrong key, null when there is none. */
export async function openOfflineJson<T>(key: CryptoKey, name: string): Promise<{ value: T; savedAt: string } | null> {
  const rec = await run<JsonRecord | undefined>(META, "readonly", (s) => s.get(JSON_PREFIX + name));
  if (!rec) return null;
  return { value: JSON.parse(new TextDecoder().decode(await unseal(key, rec))) as T, savedAt: rec.savedAt };
}

export async function removeOfflineJson(name: string) {
  if (!offlineSupported()) return;
  await run(META, "readwrite", (s) => s.delete(JSON_PREFIX + name));
}

export async function listOfflineCopies(): Promise<OfflineCopy[]> {
  if (!offlineSupported()) return [];
  try {
    const all = await run<DocRecord[]>(DOCS, "readonly", (s) => s.getAll());
    return all.map((r) => ({ id: r.id, type: r.type, savedAt: r.savedAt })).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function removeOfflineCopy(id: string) {
  await run(DOCS, "readwrite", (s) => s.delete(id));
}

/** Everything, the passphrase check included: used by "Remove offline copies" and on sign-out. */
export function clearOfflineCopies(): Promise<void> {
  if (!offlineSupported()) return Promise.resolve();
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

const VIEWER = "/offline-documents";
const STATIC_CACHE = "atlas-static-v1";
const VIEWER_CACHE = "atlas-offline-v1";

/**
 * Keeps a page with no data of its own usable without a connection: the page and every script and style
 * it names. Used for the offline documents viewer and the SOS page (the service worker serves them).
 */
export async function warmStaticPage(path: string, cacheName: string): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const res = await fetch(path, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok || res.redirected) return false;
    const html = await res.clone().text();
    await (await caches.open(cacheName)).put(path, res);
    const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? [])];
    const cache = await caches.open(STATIC_CACHE);
    await Promise.all(assets.map((a) => cache.add(a).catch(() => undefined)));
    return true;
  } catch {
    // Offline or blocked: the page is cached next time.
    return false;
  }
}

/** The offline viewer page. The copies themselves are only in IndexedDB. */
export async function warmOfflineViewer() {
  await warmStaticPage(VIEWER, VIEWER_CACHE);
}
