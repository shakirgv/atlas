import { describe, expect, it } from "vitest";
import { emojiKey, emojiSrc, isSingleEmoji, searchEmoji, type EmojiEntry } from "@/lib/emoji";

describe("emoji images", () => {
  it("names the image by codepoints without the variation selector", () => {
    expect(emojiKey("😊")).toBe("1f60a");
    expect(emojiKey("❤️")).toBe("2764");
    expect(emojiKey("❤")).toBe("2764");
    expect(emojiKey("👋🏽")).toBe("1f44b-1f3fd");
    expect(emojiKey("❤️‍🔥")).toBe("2764-200d-1f525");
    expect(emojiSrc("✈️")).toBe("/emoji/3d/2708.webp");
  });
});

describe("picking your own emoji", () => {
  it("accepts one emoji, with skin tones and joiners, and nothing else", () => {
    expect(isSingleEmoji("🥾")).toBe(true);
    expect(isSingleEmoji(" 👩‍👩‍👧 ")).toBe(true);
    expect(isSingleEmoji("👋🏽")).toBe(true);
    expect(isSingleEmoji("🇦🇿")).toBe(true);
    expect(isSingleEmoji("😊😊")).toBe(false);
    expect(isSingleEmoji("happy")).toBe(false);
    expect(isSingleEmoji("a")).toBe(false);
    expect(isSingleEmoji("")).toBe(false);
  });

  it("searches names and tags by every word typed", () => {
    const list: EmojiEntry[] = [
      { u: "😊", n: "smiling face with smiling eyes", g: 0, t: "blush happy" },
      { u: "🏔️", n: "snow-capped mountain", g: 5, t: "cold snow" },
      { u: "⛄", n: "snowman without snow", g: 8, t: "cold" },
    ];
    expect(searchEmoji(list, "snow").map((e) => e.u)).toEqual(["🏔️", "⛄"]);
    expect(searchEmoji(list, "cold mountain").map((e) => e.u)).toEqual(["🏔️"]);
    expect(searchEmoji(list, "HAPPY").map((e) => e.u)).toEqual(["😊"]);
    expect(searchEmoji(list, "  ")).toHaveLength(3);
  });
});
