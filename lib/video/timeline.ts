import { tr } from "@/lib/i18n";
/**
 * Frame timing for video export. Every exported video is rendered frame by frame from a pure function of time,
 * so frame i always shows time i / fps and carries the exact timestamp i × 1e6 / fps µs. Nothing here reads a
 * clock; it runs in tests.
 */

export const VIDEO_FPS = 30;
/** One keyframe every this many seconds, so players can seek and phones can start playback quickly. */
export const KEYFRAME_SECONDS = 2;

export const easeInOutCubic = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/** Frames in a video of `seconds` at `fps`: the last frame sits on the final time, so a 15 s video has 450. */
export const frameCount = (seconds: number, fps = VIDEO_FPS) => Math.max(1, Math.round(seconds * fps));

/** The time frame i shows, in seconds. */
export const frameTime = (i: number, fps = VIDEO_FPS) => i / fps;

/** Frame i's presentation timestamp and duration in microseconds, as WebCodecs wants them. */
export const frameTimestampUs = (i: number, fps = VIDEO_FPS) => Math.round((i * 1e6) / fps);
export const frameDurationUs = (i: number, fps = VIDEO_FPS) => frameTimestampUs(i + 1, fps) - frameTimestampUs(i, fps);

export const isKeyframe = (i: number, fps = VIDEO_FPS) => i % Math.max(1, Math.round(KEYFRAME_SECONDS * fps)) === 0;

/** H.264 bitrate: about 8 Mbps at 1080p, scaled by pixel count, never below 2.5 Mbps. */
export const videoBitrate = (width: number, height: number) => Math.round(Math.max(2_500_000, (8_000_000 * width * height) / (1920 * 1080)));

/** Seconds left, from how long the frames done so far took. null until there is enough to go on. */
export function secondsLeft(done: number, total: number, elapsedMs: number): number | null {
  if (done < 3 || elapsedMs <= 0) return null;
  return Math.max(0, ((total - done) * elapsedMs) / done / 1000);
}

/** "About 40 s left", "About 2 min left". */
export function formatSecondsLeft(s: number | null): string {
  if (s === null) return tr("video.estimating");
  if (s < 5) return tr("video.almostDone");
  if (s < 60) return tr("video.secondsLeft", { seconds: Math.round(s / 5) * 5 });
  return tr("video.minutesLeft", { minutes: Math.round(s / 60) });
}

/**
 * A slideshow's state at time t: the slide on screen, the next one fading in over it, how far the fade is
 * (eased) and a slow push-in zoom per slide. Slides hold `hold` seconds each, and the fade takes `fade` of that.
 */
export function slideshowAt(t: number, count: number, hold: number, fade: number): { index: number; next: number | null; mix: number; zoom: number; nextZoom: number } {
  const total = count * hold;
  const time = Math.min(Math.max(0, t), total);
  const index = Math.min(count - 1, Math.floor(time / hold));
  const local = time - index * hold;
  const zoomAt = (u: number) => 1 + 0.04 * easeInOutCubic(u);
  const fadeStart = hold - fade;
  const fading = index < count - 1 && local > fadeStart;
  const mix = fading ? easeInOutCubic((local - fadeStart) / fade) : 0;
  return { index, next: fading ? index + 1 : null, mix, zoom: zoomAt(local / hold), nextZoom: zoomAt(0) };
}
