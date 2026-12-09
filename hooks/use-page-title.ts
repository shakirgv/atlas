"use client";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/**
 * A page's own title for the top bar ("Russia" rather than the section's "Countries").
 * A page sets it with usePageTitle or <PageTitle>; the top bar reads it for the same path only,
 * so a title never outlives its page.
 */
type Entry = { path: string; title: string } | null;
let current: Entry = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePageTitle(title: string | null | undefined) {
  const path = usePathname();
  useEffect(() => {
    if (!title) return;
    const mine = { path, title };
    current = mine;
    emit();
    return () => {
      if (current === mine) {
        current = null;
        emit();
      }
    };
  }, [path, title]);
}

/** The title the current page set, or null when it set none. */
export function useCurrentPageTitle(): string | null {
  const path = usePathname();
  const entry = useSyncExternalStore(subscribe, () => current, () => null);
  return entry && entry.path === path ? entry.title : null;
}
