"use client";
import * as React from "react";
import { Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtClock, hour12 } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (v: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(v);
  return m ? { h: Math.min(23, Number(m[1])), m: Math.min(59, Number(m[2])) } : null;
};

/** One scrolling column of the clock: hours, minutes or AM/PM. Arrow keys move, Enter picks. */
function Column({ label, items, selected, onPick }: { label: string; items: { value: number; text: string }[]; selected: number | null; onPick: (v: number) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const col = ref.current;
    const el = col?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (col && el) col.scrollTop = el.offsetTop - col.clientHeight / 2 + el.clientHeight / 2;
  }, [selected]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const btns = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? btns.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    btns[Math.max(0, Math.min(btns.length - 1, to))]?.focus();
  };
  return (
    <div ref={ref} role="listbox" aria-label={label} onKeyDown={onKeyDown} className="scrollbar-soft relative flex h-56 w-14 flex-col gap-0.5 overflow-y-auto overscroll-contain py-[5.25rem]">
      {items.map((it) => {
        const on = it.value === selected;
        return (
          <button
            key={it.value}
            type="button"
            role="option"
            aria-selected={on}
            tabIndex={on || (selected === null && it === items[0]) ? 0 : -1}
            onClick={() => onPick(it.value)}
            className={cn("num h-9 shrink-0 rounded-lg text-sm transition-colors hover:bg-ink/5 dark:hover:bg-white/5", on && "bg-ink font-semibold text-bg hover:bg-ink dark:hover:bg-ink")}
          >
            {it.text}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The app's time picker: a button with the time that opens a clock of scrolling columns (hours, minutes,
 * and AM/PM when Settings use a 12-hour clock). `value` is "HH:MM" or "". `step` is in minutes.
 */
export function TimePicker({
  id,
  value,
  onChange,
  step = 1,
  clearable,
  disabled,
  invalid,
  className,
  placeholder = "--:--",
  triggerRef,
  onOpenChange,
  autoFocus,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedby,
}: {
  id?: string;
  value: string;
  onChange: (time: string) => void;
  step?: number;
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  placeholder?: string;
  triggerRef?: React.Ref<HTMLButtonElement>;
  onOpenChange?: (open: boolean) => void;
  autoFocus?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const t = parse(value);
  const twelve = hour12();
  const every = Math.max(1, Math.round(step));
  const minutes = Array.from({ length: Math.ceil(60 / every) }, (_, i) => i * every);
  if (t && !minutes.includes(t.m)) {
    minutes.push(t.m);
    minutes.sort((a, b) => a - b);
  }
  const set = (h: number, m: number, close = false) => {
    onChange(`${pad(h)}:${pad(m)}`);
    if (close) toggle(false);
  };
  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const pm = t ? t.h >= 12 : false;
  const hours = twelve ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => ({ value: h, text: String(h) })) : Array.from({ length: 24 }, (_, h) => ({ value: h, text: pad(h) }));
  const shownHour = t ? (twelve ? t.h % 12 || 12 : t.h) : null;
  const to24 = (h: number, isPm: boolean) => (twelve ? (h % 12) + (isPm ? 12 : 0) : h);
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          id={id}
          type="button"
          variant="secondary"
          disabled={disabled}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedby}
          aria-invalid={invalid || undefined}
          data-slot="time-trigger"
          className={cn("num w-full min-w-0 justify-start px-3 font-normal aria-invalid:border-danger", className)}
        >
          <Clock className="text-muted" />
          <span className={cn("truncate", !value && "text-muted/80")}>{value ? fmtClock(value) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2" onOpenAutoFocus={(e) => {
          e.preventDefault();
          const root = e.currentTarget as HTMLElement;
          (root.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? root.querySelector<HTMLButtonElement>('[role="option"]'))?.focus({ preventScroll: true });
        }}>
        <div className="relative flex gap-1">
          {/* The band the chosen row sits in, as on a phone's clock wheel. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-9 -translate-y-1/2 rounded-lg bg-ink/[0.04] dark:bg-white/[0.05]" />
          <Column label="Hours" items={hours} selected={shownHour} onPick={(h) => set(to24(h, pm), t?.m ?? 0)} />
          <span className="self-center text-sm font-semibold text-muted" aria-hidden>
            :
          </span>
          <Column label="Minutes" items={minutes.map((m) => ({ value: m, text: pad(m) }))} selected={t?.m ?? null} onPick={(m) => set(t?.h ?? (twelve ? 12 : 0), m, true)} />
          {twelve && (
            <Column
              label="AM or PM"
              items={[
                { value: 0, text: "AM" },
                { value: 1, text: "PM" },
              ]}
              selected={t ? (pm ? 1 : 0) : null}
              onPick={(p) => set(to24(shownHour ?? 12, p === 1), t?.m ?? 0)}
            />
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-1 border-t border-border pt-2">
          {clearable && value ? (
            <Button variant="ghost" size="sm" onClick={() => (onChange(""), toggle(false))}>
              <X /> Clear
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const d = new Date();
                set(d.getHours(), every > 1 ? Math.round(d.getMinutes() / every) * every % 60 : d.getMinutes());
              }}
            >
              Now
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toggle(false)}>
              Done
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
