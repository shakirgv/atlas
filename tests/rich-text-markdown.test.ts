import { describe, expect, it } from "vitest";
import { flattenExtensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MarkdownManager } from "@tiptap/markdown";

// The editor stores markdown, so text written before it existed must come back unchanged.
const manager = new MarkdownManager({
  extensions: flattenExtensions([StarterKit.configure({ underline: false, code: false, codeBlock: false, horizontalRule: false })]),
});
const roundTrip = (md: string) => manager.serialize(manager.parse(md)).trim();

describe("rich text editor markdown", () => {
  it.each([
    "Plain sentence.",
    "**Bold** and *italic* and ~~gone~~.",
    "## Heading\n\nText under it.",
    "### Subheading",
    "- one\n- two",
    "1. first\n2. second",
    "> A quote",
    "See [the museum](https://example.com) first.",
    "First paragraph.\n\nSecond paragraph.",
  ])("keeps %j", (md) => {
    expect(roundTrip(md)).toBe(md);
  });
});
