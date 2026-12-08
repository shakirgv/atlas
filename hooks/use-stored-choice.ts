"use client";
import { useCallback, useSyncExternalStore } from "react";

const EVENT = "atlas:stored-choice";

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
};

/** A choice between a few values, kept in localStorage. The server renders the first one. */
export function useStoredChoice<T extends string>(key: string, choices: readonly T[]): [T, (next: T) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const set = useCallback(
    (next: T) => {
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Storage can be refused (private windows); the choice then lasts until the page reloads.
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [choices.find((c) => c === stored) ?? choices[0]!, set];
}
