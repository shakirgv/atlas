"use client";
import { tr } from "@/lib/i18n";
/**
 * Recap exports: a slide as a 1080 × 1920 PNG, every slide in a ZIP, and the whole story as a video with its
 * animations. Each picture is the slide's own SVG (components/recap/recap-slide.tsx) rendered at a time t, with
 * photos and maps swapped for data URLs so a canvas may read them. Nothing is a screenshot of the page.
 */
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { embedFonts, serializeSvg, svgToPng } from "@/lib/export-image";
import { abortError, encodeVideo, type EncodedVideo, type EncodeProgress } from "@/lib/video/encode";
import { easeInOutCubic } from "@/lib/video/timeline";
import { videoSlideSeconds, type RecapSlide, type RecapStory } from "@/lib/recap";
import { snapshotsIdle } from "@/components/map/map-snapshot";
import { loadRecapMap, type MapSlide, type RecapMapPlan, type RecapMapUrls } from "./recap-map";
import { RecapSlideSvg, SLIDE_H, SLIDE_W, slidePhoto, slideSummary, type SlideFonts } from "./recap-slide";
import { accentOf } from "./use-accent";

const SIZE = { width: SLIDE_W, height: SLIDE_H };
/** Photos are embedded at this size at most: sharp at 1080 px wide, light enough to redraw for every frame. */
const PHOTO_MAX = 1080;
/** Animated part of each slide in a video, and how often it is redrawn there. */
const ANIM_SECONDS = 2.4;
const ANIM_FPS = 12;
const FADE_SECONDS = 0.5;

async function toDataUrl(url: string, max = PHOTO_MAX): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * k);
    canvas.height = Math.round(bitmap.height * k);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.86);
  } catch {
    // A photo that can't be fetched is left out rather than breaking the export.
    return null;
  }
}

const photoUrls = (s: RecapSlide): string[] => {
  switch (s.key) {
    case "cover":
    case "photos":
    case "food":
      return s.photos.flatMap((p) => [p.url ?? p.thumbUrl ?? ""]);
    case "topCity":
    case "memory":
      return s.photo ? [s.photo.url ?? s.photo.thumbUrl ?? ""] : [];
    case "planCover":
      return s.photos;
    default:
      return [];
  }
};

export type RecapRenderer = {
  count: number;
  /** The slide at time t (Infinity: finished) as standalone SVG text. */
  svg: (index: number, t: number) => string;
  png: (index: number) => Promise<Blob>;
  image: (index: number, t: number) => Promise<HTMLImageElement>;
  dispose: () => void;
};

/** Loads fonts, photos, maps and accents once, then renders any slide at any time. */
export async function createRecapRenderer(story: RecapStory, fonts: SlideFonts, signal?: AbortSignal, onStep?: (fraction: number) => void): Promise<RecapRenderer> {
  const slides = story.slides;
  const css = await embedFonts([fonts.display, fonts.body, fonts.flags]);
  const urls = [...new Set(slides.flatMap(photoUrls).filter(Boolean))];
  const data = new Map<string, string | null>();
  const steps = urls.length + slides.length;
  let done = 0;
  const step = () => onStep?.(++done / Math.max(1, steps));
  await Promise.all(
    urls.map(async (u) => {
      data.set(u, await toDataUrl(u));
      step();
    }),
  );
  if (signal?.aborted) throw abortError();
  const maps = new Map<number, { plan: RecapMapPlan; urls: RecapMapUrls }>();
  const accents: string[] = [];
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i]!;
    if (s.key === "map" || s.key === "someday") {
      const m = await loadRecapMap(s as MapSlide);
      const [base, filled] = await Promise.all([m.urls.base ? toDataUrl(m.urls.base, 1400) : null, m.urls.filled ? toDataUrl(m.urls.filled, 1400) : null]);
      maps.set(i, { plan: m.plan, urls: { base, filled } });
    }
    accents.push(await accentOf(slidePhoto(s)));
    step();
    if (signal?.aborted) throw abortError();
  }
  await snapshotsIdle();

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", width: `${SLIDE_W}px`, height: `${SLIDE_H}px`, pointerEvents: "none" });
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  const img = (u: string | null | undefined) => (u ? (u.startsWith("data:") ? u : (data.get(u) ?? null)) : null);
  const durations = videoSlideSeconds(slides.map((s) => s.key));

  const svg = (index: number, t: number) => {
    const slide = slides[index]!;
    flushSync(() =>
      root.render(<RecapSlideSvg slide={slide} story={story} t={t} duration={durations[index]!} fonts={fonts} accent={accents[index]!} assets={{ img, map: maps.get(index) }} label={slideSummary(slide, story)} />),
    );
    const el = host.querySelector("svg");
    if (!el) throw new Error(tr("recap.prepareFailed"));
    return serializeSvg(el, SIZE, css);
  };
  const image = async (index: number, t: number) => {
    const url = URL.createObjectURL(new Blob([svg(index, t)], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const el = new Image(SLIDE_W, SLIDE_H);
      el.src = url;
      await el.decode();
      return el;
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  return {
    count: slides.length,
    svg,
    image,
    png: (index) => svgToPng(svg(index, Infinity), SIZE),
    dispose: () => {
      root.unmount();
      host.remove();
    },
  };
}

/** Where each slide starts in the video, and how long it lasts (60 s at most in all). */
export function videoTimeline(story: RecapStory) {
  const durations = videoSlideSeconds(story.slides.map((s) => s.key));
  const starts: number[] = [];
  let t = 0;
  for (const d of durations) {
    starts.push(t);
    t += d;
  }
  return { durations, starts, total: t };
}

/** The whole story as a 1080 × 1920 video: each slide animates, holds with a slow push-in, then fades into the next. */
export async function renderRecapVideo(r: RecapRenderer, story: RecapStory, signal: AbortSignal, onProgress: (p: EncodeProgress) => void): Promise<EncodedVideo> {
  const { durations, starts, total } = videoTimeline(story);
  const cache = new Map<string, Promise<HTMLImageElement>>();
  const frame = (i: number, local: number) => {
    const anim = Math.min(ANIM_SECONDS, durations[i]! - FADE_SECONDS);
    const q = Math.min(anim, Math.floor(local * ANIM_FPS) / ANIM_FPS);
    const key = `${i}:${q.toFixed(3)}`;
    let hit = cache.get(key);
    if (!hit) {
      hit = r.image(i, q);
      cache.set(key, hit);
      // Only the frames around "now" are kept.
      while (cache.size > 6) cache.delete(cache.keys().next().value as string);
    }
    return { img: hit, held: local > anim ? (local - anim) / Math.max(0.1, durations[i]! - anim) : 0 };
  };
  const draw = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, zoom: number, alpha: number) => {
    const w = SLIDE_W * zoom;
    const h = SLIDE_H * zoom;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (SLIDE_W - w) / 2, (SLIDE_H - h) / 2, w, h);
    ctx.globalAlpha = 1;
  };
  return encodeVideo({
    width: SLIDE_W,
    height: SLIDE_H,
    seconds: total,
    signal,
    onProgress,
    renderFrame: async (ctx, t) => {
      let i = starts.findIndex((s, k) => t >= s && t < s + durations[k]!);
      if (i < 0) i = starts.length - 1;
      const local = t - starts[i]!;
      const cur = frame(i, local);
      ctx.fillStyle = "#07090D";
      ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
      draw(ctx, await cur.img, 1 + 0.03 * easeInOutCubic(cur.held), 1);
      const fadeStart = durations[i]! - FADE_SECONDS;
      if (i < starts.length - 1 && local > fadeStart) {
        const next = frame(i + 1, 0);
        draw(ctx, await next.img, 1, easeInOutCubic((local - fadeStart) / FADE_SECONDS));
      }
    },
  });
}
