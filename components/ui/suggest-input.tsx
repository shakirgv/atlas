"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Input } from "./input";
import { emitValue, useMergedRef } from "./native-bridge";

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * A text field with the app's own suggestion list in place of the browser's `<datalist>`: it opens while
 * typing, filters by what is typed (ignoring case and accents), and works with `register` like any input.
 * The list is drawn in place under the field, not in a portal, so it stays open inside dialogs.
 */
export function SuggestInput({ suggestions, ref, className, onFocus, onBlur, onKeyDown, onChange, ...props }: React.ComponentProps<"input"> & { suggestions: string[] }) {
  const input = React.useRef<HTMLInputElement | null>(null);
  const inputRef = useMergedRef(input, ref);
  const list = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [active, setActive] = React.useState(-1);
  const listId = React.useId();
  const q = fold(text.trim());
  const matches = suggestions.filter((s) => fold(s) !== q && (!q || fold(s).includes(q))).slice(0, 8);
  const shown = open && matches.length > 0;
  React.useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const pick = (v: string) => {
    if (input.current) emitValue(input.current, v);
    setText(v);
    setOpen(false);
  };
  return (
    <div className={cn("relative", className)}>
      <Input
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        {...props}
        onChange={(e) => {
          setText(e.target.value);
          setActive(-1);
          setOpen(true);
          onChange?.(e);
        }}
        onFocus={(e) => {
          setText(e.target.value);
          setOpen(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setOpen(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (shown && e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (shown && e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? matches.length - 1 : a - 1));
          } else if (shown && e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(matches[active]!);
          } else if (shown && e.key === "Escape") {
            // Close the list only; a dialog around it stays open.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
          onKeyDown?.(e);
        }}
      />
      {shown && (
        <div
          ref={list}
          id={listId}
          role="listbox"
          className="scrollbar-soft absolute inset-x-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1 text-ink shadow-xl animate-in fade-in-0 zoom-in-95"
        >
          {matches.map((m, i) => (
            <div
              key={m}
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              // Keep focus in the field, so picking doesn't count as leaving it.
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={() => pick(m)}
              className={cn("cursor-pointer truncate rounded-lg px-2.5 py-2 text-sm", i === active && "bg-ink/5 dark:bg-white/5")}
            >
              {m}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
