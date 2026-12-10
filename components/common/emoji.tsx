"use client";
import { useEffect, useState } from "react";
import { emojiKey, emojiSrc, loadEmojiIndex } from "@/lib/emoji";
import { cn } from "@/lib/utils";

/**
 * An emoji in Fluent 3D, the same on every device. Sized in `em`, so it follows the text size around it.
 * Falls back to the system font when there is no image for it.
 */
export function Emoji({ emoji, label, className }: { emoji: string; label?: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === emoji)
    return (
      <span role="img" aria-label={label ?? emoji} className={className}>
        {emoji}
      </span>
    );
  return (
    <img
      src={emojiSrc(emoji)}
      alt={label ?? emoji}
      draggable={false}
      decoding="async"
      onError={() => setFailed(emoji)}
      className={cn("inline-block size-[1.25em] shrink-0 select-none align-[-0.25em]", className)}
    />
  );
}

/** The emoji's English name ("smiling face with hearts"), once the picker list has loaded; null until then. */
export function useEmojiName(emoji: string | null | undefined, skip = false): string | null {
  const [names, setNames] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    if (!emoji || skip) return;
    let live = true;
    void loadEmojiIndex().then((list) => live && setNames(new Map(list.map((e) => [emojiKey(e.u), e.n]))));
    return () => {
      live = false;
    };
  }, [emoji, skip]);
  if (!emoji || skip || !names) return null;
  const name = names.get(emojiKey(emoji));
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}
