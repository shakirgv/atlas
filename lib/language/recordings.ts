"use client";
/**
 * Self-recordings stay on this device only (IndexedDB). They are never uploaded.
 * One recording per phrase; a new one replaces the old.
 */
const DB = "atlas-language";
const STORE = "recordings";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = run(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const saveRecording = (phraseId: string, blob: Blob) => tx("readwrite", (s) => s.put(blob, phraseId));
export const getRecording = (phraseId: string) => tx<Blob | undefined>("readonly", (s) => s.get(phraseId) as IDBRequest<Blob | undefined>);
export const deleteAllRecordings = () => tx("readwrite", (s) => s.clear());
export const countRecordings = () => tx<number>("readonly", (s) => s.count());

export const canRecord = () => typeof window !== "undefined" && "MediaRecorder" in window && Boolean(navigator.mediaDevices?.getUserMedia) && "indexedDB" in window;
