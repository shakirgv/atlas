"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { EMOJI_GROUPS, isSingleEmoji, loadEmojiIndex, recentEmoji, rememberEmoji, searchEmoji, type EmojiEntry } from "@/lib/emoji";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/common/emoji";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const MAX_RESULTS = 160;

/**
 * Any emoji, in Fluent 3D: search by name, browse by group, or paste one (Win + . on Windows).
 * The trigger is the child; the picked emoji goes to `onPick`.
 */
export function EmojiPicker({ onPick, children, align = "start" }: { onPick: (emoji: string) => void; children: React.ReactNode; align?: "start" | "center" | "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        {open && (
          <PickerBody
            onPick={(e) => {
              rememberEmoji(e);
              onPick(e);
              setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function PickerBody({ onPick }: { onPick: (emoji: string) => void }) {
  const t = useTranslations();
  const [list, setList] = useState<EmojiEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(0);
  const [recent] = useState(recentEmoji);

  useEffect(() => {
    let live = true;
    void loadEmojiIndex().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);

  const typed = query.trim();
  const pasted = isSingleEmoji(typed) ? typed : null;
  const shown = useMemo(() => {
    if (!list) return [];
    if (pasted) return [];
    if (typed) return searchEmoji(list, typed).slice(0, MAX_RESULTS);
    return list.filter((e) => e.g === group);
  }, [list, typed, pasted, group]);

  return (
    <div className="flex flex-col">
      <label className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Search className="size-4 text-muted" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("emoji.search")}
          aria-label={t("emoji.searchLabel")}
          className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      {!typed && (
        <div role="tablist" aria-label={t("emoji.groups")} className="flex justify-between border-b border-border px-1.5 py-1">
          {EMOJI_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              aria-label={g.label}
              title={g.label}
              onClick={() => setGroup(g.id)}
              className={cn("grid size-8 place-items-center rounded-lg text-lg transition-colors", group === g.id ? "bg-accent-soft" : "opacity-70 hover:bg-ink/5 hover:opacity-100")}
            >
              <Emoji emoji={g.icon} />
            </button>
          ))}
        </div>
      )}
      <div className="max-h-72 overflow-y-auto p-2">
        {!typed && recent.length > 0 && (
          <Section title={t("emoji.recent")}>
            {recent.map((e) => (
              <Cell key={e} emoji={e} label={e} onPick={onPick} />
            ))}
          </Section>
        )}
        {pasted ? (
          <Section title={t("emoji.useThis")}>
            <Cell emoji={pasted} label={pasted} onPick={onPick} />
          </Section>
        ) : !list ? (
          <p className="p-4 text-center text-sm text-muted">{t("emoji.loading")}</p>
        ) : shown.length ? (
          <Section title={typed ? t("cities.addDialog.results") : (EMOJI_GROUPS.find((g) => g.id === group)?.label ?? "")}>
            {shown.map((e) => (
              <Cell key={e.u} emoji={e.u} label={e.n} onPick={onPick} />
            ))}
          </Section>
        ) : (
          <p className="p-4 text-center text-sm text-muted">{t("emoji.noMatch", { query: typed })}</p>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 last:mb-0">
      <p className="px-1 pb-1 text-xs font-medium text-muted">{title}</p>
      <div className="grid grid-cols-8 gap-0.5">{children}</div>
    </div>
  );
}

function Cell({ emoji, label, onPick }: { emoji: string; label: string; onPick: (emoji: string) => void }) {
  return (
    <button type="button" onClick={() => onPick(emoji)} title={label} aria-label={label} className="grid aspect-square place-items-center rounded-lg text-2xl transition-transform hover:scale-110 hover:bg-ink/5">
      <Emoji emoji={emoji} className="size-7" />
    </button>
  );
}
