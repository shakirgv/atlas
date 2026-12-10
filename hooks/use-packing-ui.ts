"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";

/** What the Packing page remembers per trip, in this browser only. */
export type PackingUi = {
  /** Collapsed category or bag sections, by name or bag id. */
  collapsed: string[];
  /** null: not chosen yet (on in packing mode, off elsewhere). */
  hidePacked: boolean | null;
  search: string;
  groupBy: "category" | "bag";
  /** null: not chosen yet, so the page picks (Return trip from the last day of the trip). */
  view: "list" | "shopping" | "return" | null;
  /** Suggestions panel open. */
  suggestions: boolean;
  /** Suggestions dismissed while the database couldn't keep them (023 not run). */
  dismissed: string[];
  /** Ticked "Don't forget" checks of return packing. */
  returnChecks: string[];
};

const DEFAULTS: PackingUi = { collapsed: [], hidePacked: null, search: "", groupBy: "category", view: null, suggestions: true, dismissed: [], returnChecks: [] };
const EVENT = "atlas:packing-ui";
const key = (tripId: string) => `atlas.packing.${tripId}`;

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
};

function read(raw: string | null): PackingUi {
  if (!raw) return DEFAULTS;
  try {
    const v = JSON.parse(raw) as Partial<PackingUi>;
    return {
      collapsed: Array.isArray(v.collapsed) ? v.collapsed.filter((x) => typeof x === "string") : [],
      hidePacked: typeof v.hidePacked === "boolean" ? v.hidePacked : null,
      search: typeof v.search === "string" ? v.search : "",
      groupBy: v.groupBy === "bag" ? "bag" : "category",
      view: v.view === "list" || v.view === "shopping" || v.view === "return" ? v.view : null,
      suggestions: v.suggestions !== false,
      dismissed: Array.isArray(v.dismissed) ? v.dismissed.filter((x) => typeof x === "string") : [],
      returnChecks: Array.isArray(v.returnChecks) ? v.returnChecks.filter((x) => typeof x === "string") : [],
    };
  } catch {
    return DEFAULTS;
  }
}

/** Collapsed sections, filters and the open view of one trip's list, kept in localStorage. */
export function usePackingUi(tripId: string): [PackingUi, (patch: Partial<PackingUi> | ((ui: PackingUi) => Partial<PackingUi>)) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key(tripId));
      } catch {
        return null;
      }
    },
    () => null,
  );
  const ui = useMemo(() => read(raw), [raw]);
  const set = useCallback(
    (patch: Partial<PackingUi> | ((ui: PackingUi) => Partial<PackingUi>)) => {
      let current = DEFAULTS;
      try {
        current = read(window.localStorage.getItem(key(tripId)));
      } catch {
        // Storage refused: the change lasts until the page reloads.
      }
      const next = { ...current, ...(typeof patch === "function" ? patch(current) : patch) };
      try {
        window.localStorage.setItem(key(tripId), JSON.stringify(next));
      } catch {
        // As above.
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [tripId],
  );
  return [ui, set];
}
