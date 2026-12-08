import { describe, expect, it } from "vitest";
import { easeInOutCubic, formatSecondsLeft, frameCount, frameDurationUs, frameTime, frameTimestampUs, isKeyframe, secondsLeft, slideshowAt, videoBitrate } from "@/lib/video/timeline";

describe("video timeline", () => {
  it("has duration × fps frames with exact, gap-free timestamps", () => {
    expect(frameCount(15)).toBe(450);
    expect(frameCount(16, 30)).toBe(480);
    expect(frameTime(30)).toBe(1);
    expect(frameTimestampUs(0)).toBe(0);
    expect(frameTimestampUs(412)).toBe(Math.round((412 * 1e6) / 30));
    // Durations add up to the next timestamp, so the stream has no gaps or overlaps.
    let t = 0;
    for (let i = 0; i < 450; i++) {
      expect(frameTimestampUs(i)).toBe(t);
      t += frameDurationUs(i);
    }
    expect(t).toBe(15_000_000);
  });

  it("puts a keyframe every 2 seconds", () => {
    expect(isKeyframe(0)).toBe(true);
    expect(isKeyframe(59)).toBe(false);
    expect(isKeyframe(60)).toBe(true);
  });

  it("eases in and out and stays in range", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
  });

  it("targets about 8 Mbps at 1080p", () => {
    expect(videoBitrate(1080, 1920)).toBe(8_000_000);
    expect(videoBitrate(720, 1280)).toBeGreaterThanOrEqual(2_500_000);
  });

  it("estimates time left", () => {
    expect(secondsLeft(1, 900, 100)).toBeNull();
    expect(secondsLeft(450, 900, 30_000)).toBe(30);
    expect(formatSecondsLeft(null)).toBe("Estimating time left…");
    expect(formatSecondsLeft(31)).toBe("About 30 s left");
    expect(formatSecondsLeft(150)).toBe("About 3 min left");
  });

  it("crossfades slides smoothly", () => {
    const hold = 3.5;
    const fade = 0.7;
    expect(slideshowAt(0, 3, hold, fade)).toMatchObject({ index: 0, next: null, mix: 0, zoom: 1 });
    // Mid-fade into slide 2.
    const mid = slideshowAt(hold - fade / 2, 3, hold, fade);
    expect(mid.index).toBe(0);
    expect(mid.next).toBe(1);
    expect(mid.mix).toBeCloseTo(0.5);
    // Right after the switch the new slide shows on its own at the zoom it faded in with.
    const after = slideshowAt(hold + 1e-6, 3, hold, fade);
    expect(after).toMatchObject({ index: 1, next: null, mix: 0 });
    expect(after.zoom).toBeCloseTo(mid.nextZoom);
    // The last slide never fades into anything.
    expect(slideshowAt(3 * hold - 0.1, 3, hold, fade).next).toBeNull();
    expect(slideshowAt(99, 3, hold, fade).index).toBe(2);
  });
});
