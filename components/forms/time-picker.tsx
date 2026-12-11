"use client";
import * as React from "react";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { fmtClock, hour12 } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (v: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(v);
  return m ? { h: Math.min(23, Number(m[1])), m: Math.min(59, Number(m[2])) } : null;
};

/** Row height of the wheel, in px; the scroll maths below depend on it. */
const ROW = 40;
/** Fades the wheel out above and below the chosen row. */
const FADE = "linear-gradient(to bottom, transparent, black 32%, black 68%, transparent)";

/**
 * One wheel of the clock (hours, minutes or AM/PM), as on a phone: scroll or swipe and it snaps, and the row
 * that settles in the middle band is picked; a click picks a row too. Arrow keys, Home, End and Page keys work.
 */
function Wheel({ label, items, selected, onPick }: { label: string; items: { value: number; text: string }[]; selected: number | null; onPick: (v: number) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const user = React.useRef(false);
  const settle = React.useRef<number | undefined>(undefined);
  const placed = React.useRef(false);
  const id = React.useId();
  const index = items.findIndex((it) => it.value === selected);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || index < 0) return;
    const top = index * ROW;
    if (Math.abs(el.scrollTop - top) > 1) el.scrollTo({ top, behavior: placed.current ? "smooth" : "instant" });
    placed.current = true;
  }, [index]);
  const onScroll = () => {
    // Only a person's scroll picks; the wheel placing itself on open must not set a time.
    if (!user.current) return;
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
      if (items[i]!.value !== selected) onPick(items[i]!.value);
    }, 110);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const from = index < 0 ? 0 : index;
    const to = ({ ArrowDown: from + 1, ArrowUp: from - 1, Home: 0, End: items.length - 1, PageDown: from + 5, PageUp: from - 5 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onPick(items[Math.max(0, Math.min(items.length - 1, to))]!.value);
  };
  const touched = () => {
    user.current = true;
  };
  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      aria-activedescendant={index >= 0 ? `${id}-${index}` : undefined}
      onScroll={onScroll}
      onWheel={touched}
      onPointerDown={touched}
      onTouchStart={touched}
      onKeyDown={onKeyDown}
      style={{ maskImage: FADE, WebkitMaskImage: FADE, height: ROW * 5, paddingBlock: ROW * 2 }}
      className="scrollbar-none relative z-10 min-w-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      {items.map((it, i) => {
        const on = i === index;
        return (
          <div
            key={it.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={on}
            onClick={() => onPick(it.value)}
            style={{ height: ROW }}
            className={cn("num flex cursor-pointer snap-center select-none items-center justify-center text-[17px] transition-colors", on ? "font-semibold text-ink" : "text-muted hover:text-ink")}
          >
            {it.text}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The app's time picker: a button with the time that opens a wheel clock (hours, minutes, and AM/PM when
 * Settings use a 12-hour clock). `value` is "HH:MM" or "". `step` is in minutes.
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
  const tx = useTranslations("datePicker");
  const [open, setOpen] = React.useState(false);
  const t = parse(value);
  const twelve = hour12();
  const every = Math.max(1, Math.round(step));
  const minutes = Array.from({ length: Math.ceil(60 / every) }, (_, i) => i * every);
  if (t && !minutes.includes(t.m)) {
    minutes.push(t.m);
    minutes.sort((a, b) => a - b);
  }
  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const set = (h: number, m: number) => onChange(`${pad(h)}:${pad(m)}`);
  const pm = t ? t.h >= 12 : false;
  const hours = twelve ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => ({ value: h, text: String(h) })) : Array.from({ length: 24 }, (_, h) => ({ value: h, text: pad(h) }));
  const shownHour = t ? (twelve ? t.h % 12 || 12 : t.h) : null;
  const to24 = (h: number, isPm: boolean) => (twelve ? (h % 12) + (isPm ? 12 : 0) : h);
  const now = () => {
    const d = new Date();
    // Round to the step, carrying into the next hour (14:58 on a 5-minute step is 15:00).
    const total = (Math.round((d.getHours() * 60 + d.getMinutes()) / every) * every) % (24 * 60);
    set(Math.floor(total / 60), total % 60);
  };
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
      <PopoverContent
        align="start"
        className="w-64 overflow-hidden p-0"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true });
        }}
      >
        <div className="border-b border-border px-4 pb-2.5 pt-3 text-center">
          <p className={cn("num font-display text-[28px] leading-none", !value && "text-muted/60")}>{value ? fmtClock(value) : placeholder}</p>
        </div>
        <div className="relative flex items-stretch gap-1 px-3 py-2">
          {/* The band the chosen row settles in, across every wheel. */}
          <div aria-hidden style={{ height: ROW }} className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-xl bg-ink/[0.05] dark:bg-white/[0.07]" />
          <Wheel label={tx("hours")} items={hours} selected={shownHour} onPick={(h) => set(to24(h, pm), t?.m ?? 0)} />
          <span aria-hidden className="relative z-10 self-center pb-0.5 text-lg font-semibold text-muted">
            :
          </span>
          <Wheel label={tx("minutes")} items={minutes.map((m) => ({ value: m, text: pad(m) }))} selected={t?.m ?? null} onPick={(m) => set(t?.h ?? (twelve ? 12 : 0), m)} />
          {twelve && (
            <Wheel
              label={tx("amOrPm")}
              items={[
                { value: 0, text: tx("am") },
                { value: 1, text: tx("pm") },
              ]}
              selected={t ? (pm ? 1 : 0) : null}
              onPick={(p) => set(to24(shownHour ?? 12, p === 1), t?.m ?? 0)}
            />
          )}
        </div>
        <div className="flex items-center gap-1 border-t border-border p-2">
          {clearable && value && (
            <Button variant="ghost" size="sm" className="text-muted" onClick={() => (onChange(""), toggle(false))}>
              {tx("clear")}
            </Button>
          )}
          <Button variant="ghost" size="sm" className="ms-auto" onClick={now}>
            {tx("now")}
          </Button>
          <Button size="sm" onClick={() => toggle(false)}>
            {tx("done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
