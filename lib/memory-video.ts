import { tr } from "@/lib/i18n";
/** Timing for the memories video: a title intro, the photos, a route-map outro, never longer than 60 s. */

export const VIDEO_INTRO = 2.5;
export const VIDEO_OUTRO = 3.5;
export const VIDEO_MAX_SECONDS = 60;

export const VIDEO_SHAPES = {
  "9:16": { width: 1080, height: 1920, get hint() { return tr("memories.video.stories"); } },
  "1:1": { width: 1080, height: 1080, get hint() { return tr("memories.video.square"); } },
  "16:9": { width: 1920, height: 1080, get hint() { return tr("memories.video.wide"); } },
} as const;
export type VideoShape = keyof typeof VIDEO_SHAPES;

/** How many photos fit in 60 s at this pace. */
export const maxVideoPhotos = (seconds: number) => Math.max(1, Math.floor((VIDEO_MAX_SECONDS - VIDEO_INTRO - VIDEO_OUTRO) / seconds));

/** All the photos when they fit; otherwise an even pick across them, first and last included, in order. */
export function pickVideoSlides<T>(slides: T[], seconds: number): T[] {
  const max = maxVideoPhotos(seconds);
  if (slides.length <= max) return slides;
  if (max === 1) return [slides[0]!];
  return Array.from({ length: max }, (_, i) => slides[Math.round((i * (slides.length - 1)) / (max - 1))]!);
}
