"use client";
import { useEffect, useState } from "react";
import { accentFor, dominantColor, RECAP_ACCENT } from "@/lib/recap-color";

const cache = new Map<string, Promise<string>>();

/** The accent colour of a picture: its dominant colour if that passes WCAG AA on the slide, else the default. */
export function accentOf(url: string | null): Promise<string> {
  if (!url) return Promise.resolve(RECAP_ACCENT);
  const hit = cache.get(url);
  if (hit) return hit;
  const job = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(RECAP_ACCENT);
        ctx.drawImage(img, 0, 0, 48, 48);
        resolve(accentFor(dominantColor(ctx.getImageData(0, 0, 48, 48).data)));
      } catch {
        // A picture the browser won't let us read keeps the default palette.
        resolve(RECAP_ACCENT);
      }
    };
    img.onerror = () => resolve(RECAP_ACCENT);
    img.src = url;
  });
  cache.set(url, job);
  return job;
}

/** The accent for the picture on screen; the default until it is known. */
export function useAccent(url: string | null) {
  const [state, setState] = useState<{ url: string | null; accent: string }>({ url: null, accent: RECAP_ACCENT });
  useEffect(() => {
    let live = true;
    void accentOf(url).then((accent) => live && setState({ url, accent }));
    return () => {
      live = false;
    };
  }, [url]);
  return state.url === url ? state.accent : RECAP_ACCENT;
}
