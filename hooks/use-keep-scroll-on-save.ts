"use client";
import { useEffect } from "react";

/** How long after a save's answer a jump to the top is undone. */
const GUARD_MS = 1500;

/**
 * Keeps the page where it was when a save comes back. After a server action Next renders the page again, and
 * when a list has written its open sections into the address since the page was loaded (`?open=`), Next takes
 * that as a new page and scrolls to the top. This puts the scroll back, unless the address changed path or the
 * user scrolled, clicked or typed in the meantime.
 */
export function useKeepScrollOnSave() {
  useEffect(() => {
    const original = window.fetch;
    let guard: { y: number; path: string; until: number } | null = null;

    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const res = await original.call(this, input, init);
      // Server actions carry this header. The scroll is read when the answer arrives, before the page is drawn again.
      if (headers.has("next-action") && window.scrollY > 200) guard = { y: window.scrollY, path: location.pathname, until: Date.now() + GUARD_MS };
      return res;
    };

    const onScroll = () => {
      if (!guard) return;
      if (Date.now() > guard.until || location.pathname !== guard.path) return void (guard = null);
      // Next may jump first and glide after; each move away is put back while the guard lasts.
      if (window.scrollY < guard.y - 300) window.scrollTo({ top: guard.y, behavior: "instant" });
    };
    const stop = () => (guard = null);
    window.addEventListener("scroll", onScroll, { passive: true });
    for (const e of ["wheel", "touchstart", "keydown", "pointerdown"] as const) window.addEventListener(e, stop, { passive: true, capture: true });
    return () => {
      window.fetch = original;
      window.removeEventListener("scroll", onScroll);
      for (const e of ["wheel", "touchstart", "keydown", "pointerdown"] as const) window.removeEventListener(e, stop, { capture: true });
    };
  }, []);
}
