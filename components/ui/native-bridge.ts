/**
 * Helpers for the app's own pickers that stand in for a browser control (select, date, time) but keep a
 * hidden native element underneath, so `react-hook-form`'s `register`, `name`, `required`, `defaultValue`
 * and controlled `value`/`onChange` keep working unchanged.
 */
import * as React from "react";

export function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const r of refs) {
      if (typeof r === "function") r(node);
      else if (r) (r as React.RefObject<T | null>).current = node;
    }
  };
}

/** One ref callback that fills a local ref and the caller's ref (a `register` callback or a ref object). */
export function useMergedRef<T>(local: React.RefObject<T | null>, ref: React.Ref<T> | undefined) {
  return React.useCallback((node: T | null) => mergeRefs(local, ref)(node), [local, ref]);
}

/** Sets a native input's or select's value past React's value tracker and fires the event React listens to. */
export function emitValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

/**
 * Calls `onSet` whenever code assigns `el.value` (or `selectedIndex`) directly, as a form library's
 * `reset()` or `setValue()` does without firing any event. Wraps whatever descriptor is already there
 * (React's own tracker on inputs), so nothing else changes. Returns the undo.
 */
export function watchValue(el: HTMLInputElement | HTMLSelectElement, onSet: () => void) {
  const proto = Object.getPrototypeOf(el) as object;
  const undo: (() => void)[] = [];
  for (const key of el instanceof HTMLSelectElement ? ["value", "selectedIndex"] : ["value"]) {
    const own = Object.getOwnPropertyDescriptor(el, key);
    const base = own ?? Object.getOwnPropertyDescriptor(proto, key) ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(proto), key);
    if (!base?.get || !base.set) continue;
    Object.defineProperty(el, key, {
      configurable: true,
      enumerable: base.enumerable,
      get() {
        return base.get!.call(this);
      },
      set(v) {
        base.set!.call(this, v);
        queueMicrotask(onSet);
      },
    });
    undo.push(() => {
      if (own) Object.defineProperty(el, key, own);
      else delete (el as unknown as Record<string, unknown>)[key];
    });
  }
  return () => undo.forEach((u) => u());
}

/** A blur event shaped enough for `react-hook-form`'s `onBlur`, which reads `target.name`. */
export function fakeBlur<T extends HTMLElement>(el: T) {
  return { target: el, currentTarget: el, type: "blur" } as unknown as React.FocusEvent<T>;
}

/** Visually hidden but still in the form, so `required` and form submission keep working. */
export const HIDDEN_NATIVE = "pointer-events-none absolute inset-0 h-full w-full opacity-0";
