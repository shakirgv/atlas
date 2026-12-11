"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  addPackingItems,
  deletePackingItems,
  moveItems,
  restorePackingItems,
  setItemState,
  setReturnPacked,
  syncPackingChanges,
  updatePackingItem,
  type PackingChange,
} from "@/actions/packing";
import { stateFields, type ItemState } from "@/lib/packing";
import type { PackingPageData } from "@/lib/server/packing-data";
import type { PackingItem } from "@/lib/types";

type Result = { ok: boolean; error?: string };
type ItemPatch = Parameters<typeof updatePackingItem>[1];

export type PackingStore = {
  data: PackingPageData;
  /** The list with my unsaved and offline changes on top. */
  items: PackingItem[];
  online: boolean;
  /** Ticks waiting to sync. */
  queued: number;
  pending: boolean;
  run: (fn: () => Promise<Result>, done?: string) => void;
  setState: (ids: string[], state: ItemState) => void;
  setReturn: (ids: string[], packed: boolean) => void;
  patch: (id: string, patch: ItemPatch) => void;
  move: (ids: string[], to: { category?: string; bagId?: string | null }) => void;
  remove: (ids: string[]) => void;
  add: (items: Parameters<typeof addPackingItems>[1]) => void;
};

const Ctx = createContext<PackingStore | null>(null);

export function usePacking() {
  const s = useContext(Ctx);
  if (!s) throw new Error("usePacking must be used inside PackingProvider");
  return s;
}

// ---------------------------------------------------------------------------
// Offline queue: ticks made without a connection, kept in localStorage until they sync.
// ---------------------------------------------------------------------------

const QUEUE_EVENT = "atlas:packing-queue";
const queueKey = (tripId: string) => `atlas.packing-queue.${tripId}`;

function readQueue(tripId: string): PackingChange[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(queueKey(tripId)) ?? "[]") as PackingChange[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeQueue(tripId: string, list: PackingChange[]) {
  try {
    if (list.length) window.localStorage.setItem(queueKey(tripId), JSON.stringify(list.slice(-1000)));
    else window.localStorage.removeItem(queueKey(tripId));
  } catch {
    // Storage refused: the ticks stay on screen until the page reloads.
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

const subscribeQueue = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(QUEUE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(QUEUE_EVENT, cb);
  };
};

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** A server action that never reached the server (no connection) throws instead of returning. */
const isNetworkError = (e: unknown) => e instanceof TypeError || (e instanceof Error && /fetch|network|failed to/i.test(e.message));

export function PackingProvider({ data, children }: { data: PackingPageData; children: React.ReactNode }) {
  const t = useTranslations();
  const router = useRouter();
  const tripId = data.trip.id;
  const [pending, start] = useTransition();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const queueRaw = useSyncExternalStore(
    subscribeQueue,
    () => {
      try {
        return window.localStorage.getItem(queueKey(tripId)) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const queue = useMemo<PackingChange[]>(() => {
    try {
      return queueRaw ? (JSON.parse(queueRaw) as PackingChange[]) : [];
    } catch {
      return [];
    }
  }, [queueRaw]);

  // Changes shown before the server answers. Dropped when a fresh list arrives from the server.
  const [overlay, setOverlay] = useState<{ base: PackingItem[]; patches: Record<string, Partial<PackingItem>>; gone: string[] }>({ base: data.items, patches: {}, gone: [] });
  if (overlay.base !== data.items) setOverlay({ base: data.items, patches: {}, gone: [] });

  const items = useMemo(() => {
    const gone = new Set(overlay.gone);
    const fromQueue: Record<string, Partial<PackingItem>> = {};
    for (const c of [...queue].sort((a, b) => a.at.localeCompare(b.at))) {
      const p = (fromQueue[c.id] ??= {});
      (p as Record<string, boolean>)[c.field] = c.value;
      if (c.field === "packed" && c.value) p.to_buy = false;
    }
    return data.items.filter((i) => !gone.has(i.id)).map((i) => ({ ...i, ...fromQueue[i.id], ...overlay.patches[i.id] }));
  }, [data.items, overlay, queue]);

  const local = useCallback((ids: string[], p: Partial<PackingItem>) => setOverlay((o) => ({ ...o, patches: { ...o.patches, ...Object.fromEntries(ids.map((id) => [id, { ...o.patches[id], ...p }])) } })), []);

  const run = useCallback(
    (fn: () => Promise<Result>, done?: string) =>
      start(async () => {
        try {
          const res = await fn();
          if (!res.ok) return void toast.error(res.error ?? t("packing.somethingWrong"));
          if (done) toast.success(done);
        } catch (e) {
          toast.error(isNetworkError(e) ? t("packing.store.youreOfflineChangeNeedsConnection") : t("packing.somethingWrong"));
        }
      }),
    [],
  );

  const enqueue = useCallback(
    (ids: string[], fields: Partial<Record<PackingChange["field"], boolean>>) => {
      const at = new Date().toISOString();
      const add = ids.flatMap((id) => Object.entries(fields).map(([field, value]) => ({ id, field: field as PackingChange["field"], value: Boolean(value), at })));
      writeQueue(tripId, [...readQueue(tripId), ...add]);
    },
    [tripId],
  );

  /** A tick: saved now when online, queued when not (or when the request fails for want of a connection). */
  const tick = useCallback(
    (ids: string[], fields: Partial<Record<PackingChange["field"], boolean>>, send: () => Promise<Result>) => {
      if (!navigator.onLine) return enqueue(ids, fields);
      local(ids, fields);
      start(async () => {
        try {
          const res = await send();
          if (!res.ok) toast.error(res.error ?? t("packing.somethingWrong"));
        } catch (e) {
          if (isNetworkError(e)) enqueue(ids, fields);
          else toast.error(t("packing.somethingWrong"));
        }
      });
    },
    [enqueue, local],
  );

  const setState = useCallback(
    (ids: string[], state: ItemState) => {
      const f = stateFields(state);
      tick(ids, state === "to_buy" ? f : f.packed ? { packed: true, to_buy: false } : { packed: false, to_buy: false }, () => setItemState(ids, state));
    },
    [tick],
  );

  const setReturn = useCallback((ids: string[], packed: boolean) => tick(ids, { return_packed: packed }, () => setReturnPacked(ids, packed)), [tick]);

  const patch = useCallback(
    (id: string, p: ItemPatch) => {
      local([id], p as Partial<PackingItem>);
      run(() => updatePackingItem(id, p));
    },
    [local, run],
  );

  const move = useCallback(
    (ids: string[], to: { category?: string; bagId?: string | null }) => {
      local(ids, { ...(to.category !== undefined ? { category: to.category } : {}), ...(to.bagId !== undefined ? { bag_id: to.bagId } : {}) });
      run(() => moveItems(ids, to));
    },
    [local, run],
  );

  const remove = useCallback(
    (ids: string[]) => {
      setOverlay((o) => ({ ...o, gone: [...o.gone, ...ids] }));
      start(async () => {
        try {
          const res = await deletePackingItems(ids);
          if (!res.ok) {
            setOverlay((o) => ({ ...o, gone: o.gone.filter((g) => !ids.includes(g)) }));
            return void toast.error(res.error ?? t("packing.somethingWrong"));
          }
          const rows = res.data.rows;
          toast.success(rows.length === 1 ? t("packing.deletedOne", { name: rows[0]!.label }) : t("packing.store.deleted", { items: tr("units.items", { count: rows.length }) }), {
            action: { label: t("common.undo"), onClick: () => run(() => restorePackingItems(rows), tr("packing.toasts.itemsRestored", { count: rows.length })) },
          });
        } catch {
          setOverlay((o) => ({ ...o, gone: o.gone.filter((g) => !ids.includes(g)) }));
          toast.error(t("packing.offlineDelete"));
        }
      });
    },
    [run],
  );

  const add = useCallback(
    (list: Parameters<typeof addPackingItems>[1]) =>
      start(async () => {
        try {
          const res = await addPackingItems(tripId, list);
          if (!res.ok) return void toast.error(res.error ?? t("packing.somethingWrong"));
          if (res.data.warning) toast.warning(res.data.warning);
          else if (res.data.added === 0) toast.info(list.length === 1 ? t("packing.store.itsListAlready") : t("packing.store.theyreAllListAlready"));
        } catch {
          toast.error(t("packing.offlineAdd"));
        }
      }),
    [tripId],
  );

  // Back online: send the queued ticks. The newest change wins on the server.
  const syncing = useRef(false);
  useEffect(() => {
    if (!online || !queue.length || syncing.current) return;
    syncing.current = true;
    const sent = queue;
    syncPackingChanges(sent)
      .then((res) => {
        if (!res.ok) return void toast.error(res.error ?? t("packing.store.couldntSyncPackingList"));
        const left = readQueue(tripId).filter((c) => !sent.some((s) => s.id === c.id && s.field === c.field && s.at === c.at));
        writeQueue(tripId, left);
        toast.success(t("packing.store.synced", { offlineChanges: tr("units.offlineChanges", { count: sent.length }) }));
        router.refresh();
      })
      .catch(() => {
        // Still no connection: try again on the next "online" event.
      })
      .finally(() => {
        syncing.current = false;
      });
  }, [online, queue, tripId, router]);

  const value = useMemo<PackingStore>(
    () => ({ data, items, online, queued: queue.length, pending, run, setState, setReturn, patch, move, remove, add }),
    [data, items, online, queue.length, pending, run, setState, setReturn, patch, move, remove, add],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
