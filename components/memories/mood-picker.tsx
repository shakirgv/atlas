"use client";
import { useTranslations } from "next-intl";
import { useMemo, useSyncExternalStore } from "react";
import { SmilePlus } from "lucide-react";
import { parseRecentEmoji, recentEmojiSnapshot, subscribeRecentEmoji } from "@/lib/emoji";
import { MOODS, moodLabel } from "@/lib/memory-checks";
import { cn } from "@/lib/utils";
import { Emoji, useEmojiName } from "@/components/common/emoji";
import { EmojiPicker } from "@/components/common/emoji-picker";
import { Tooltip } from "@/components/ui/tooltip";

const PRESETS: string[] = MOODS.map((m) => m.emoji);
const MAX_OWN = 6;

/** The ten preset moods, the emoji I picked myself lately, and + for any other emoji. Clicking the chosen one clears it. */
export function MoodPicker({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const t = useTranslations();
  // localStorage isn't there on the server: it renders with none and fills in after hydration.
  const raw = useSyncExternalStore(subscribeRecentEmoji, recentEmojiSnapshot, () => "[]");
  const recent = useMemo(() => parseRecentEmoji(raw), [raw]);
  const own = [...new Set([...(value && !PRESETS.includes(value) ? [value] : []), ...recent.filter((e) => !PRESETS.includes(e))])].slice(0, MAX_OWN);
  const preset = moodLabel(value);
  const name = useEmojiName(value, Boolean(preset));
  const label = preset ?? name;

  const chip = (emoji: string, text: string | null) => (
    <Tooltip key={emoji} content={text ?? emoji}>
      <button
        type="button"
        role="radio"
        aria-checked={value === emoji}
        aria-label={text ?? emoji}
        onClick={() => onChange(value === emoji ? "" : emoji)}
        className={cn("grid size-9 place-items-center rounded-full text-xl transition-transform hover:scale-110", value === emoji && "bg-accent-soft ring-2 ring-accent")}
      >
        <Emoji emoji={emoji} label={text ?? emoji} />
      </button>
    </Tooltip>
  );

  return (
    <div className="flex flex-col gap-1">
      <div role="radiogroup" aria-label={t("memories.filter.mood")} className="flex flex-wrap items-center gap-1">
        {MOODS.map((m) => chip(m.emoji, m.label))}
        {own.length > 0 && <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />}
        {own.map((e) => chip(e, e === value ? name : null))}
        <EmojiPicker
          onPick={onChange}
        >
          <button type="button" aria-label={t("memories.composer.moodChooseOther")} title={t("memories.composer.moodChooseOther")} className="grid size-9 place-items-center rounded-full border border-dashed border-border text-muted transition-colors hover:border-accent hover:text-accent">
            <SmilePlus className="size-4" />
          </button>
        </EmojiPicker>
      </div>
      <p className="h-4 pl-1 text-xs text-muted" aria-live="polite">
        {value ? t("memories.composer.moodClear", { mood: label ?? "Your emoji" }) : ""}
      </p>
    </div>
  );
}
