"use client";
import { useEffect, useRef, useState } from "react";
import { addDays, addMonths, addYears, endOfMonth, getDay, startOfMonth } from "date-fns";
import { useTranslations } from "next-intl";
import { formatDate, monthNames, weekdayNames } from "@/lib/format";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { useMediaQuery } from "@/hooks/use-media-query";
import { fmtRange, isoDate, toDate, weekStartsOn } from "@/lib/dates";
import { lengthText } from "@/lib/trip-status";
import { cn } from "@/lib/utils";


export type Range = { start: string; end: string };

/** The next range after a day is clicked: the first click starts it, the second ends it. */
/** The day a calendar key moves to: arrows a day or a week, Home and End the week, Page Up and Down a month (Shift: a year). */
export function dayForKey(e: Pick<React.KeyboardEvent, "key" | "shiftKey">, day: string): Date | null {
  const d = toDate(day)!;
  const weekday = (getDay(d) - weekStartsOn() + 7) % 7;
  switch (e.key) {
    case "ArrowLeft": return addDays(d, -1);
    case "ArrowRight": return addDays(d, 1);
    case "ArrowUp": return addDays(d, -7);
    case "ArrowDown": return addDays(d, 7);
    case "Home": return addDays(d, -weekday);
    case "End": return addDays(d, 6 - weekday);
    case "PageUp": return e.shiftKey ? addYears(d, -1) : addMonths(d, -1);
    case "PageDown": return e.shiftKey ? addYears(d, 1) : addMonths(d, 1);
    default: return null;
  }
}

export function pickDay(range: Range, day: string): Range {
  if (!range.start || range.end || day < range.start) return { start: day, end: "" };
  return { start: range.start, end: day };
}

/** One month of days; a range is drawn from `range`, a single date is a range of one day. */
export function Month({
  month,
  range,
  hover,
  cursor,
  onPick,
  onHover,
  onKey,
  min,
  max,
}: {
  min?: string;
  max?: string;
  month: Date;
  range: Range;
  hover: string;
  cursor: string;
  onPick: (day: string) => void;
  onHover: (day: string) => void;
  onKey: (e: React.KeyboardEvent, day: string) => void;
}) {
  const lead = (getDay(month) - weekStartsOn() + 7) % 7;
  const days = endOfMonth(month).getDate();
  // While the end is still open, the days under the pointer show what would be picked.
  const end = range.end || (range.start && hover > range.start ? hover : "");
  // Weekday initials in the interface language, starting on the day chosen in Settings.
  const names = weekdayNames("short");
  const weekdays = Array.from({ length: 7 }, (_, i) => names[(i + weekStartsOn()) % 7]!);
  return (
    <div role="grid" aria-label={formatDate(month, "LLLL yyyy")} className="min-w-0 max-w-64 flex-1 basis-0">
      <p className="mb-1 text-center text-sm font-semibold" aria-hidden>
        {formatDate(month, "LLLL yyyy")}
      </p>
      <div className="grid grid-cols-7 text-center text-[11px] text-muted" aria-hidden>
        {weekdays.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = isoDate(addDays(month, i));
          const isStart = day === range.start;
          const isEnd = day === range.end;
          const inside = Boolean(range.start && end && day > range.start && day < end);
          const off = Boolean((min && day < min) || (max && day > max));
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              tabIndex={day === cursor ? 0 : -1}
              aria-label={formatDate(toDate(day)!, "d MMMM yyyy")}
              aria-pressed={isStart || isEnd || inside}
              aria-disabled={off || undefined}
              onClick={() => !off && onPick(day)}
              onPointerEnter={() => onHover(day)}
              onKeyDown={(e) => onKey(e, day)}
              className={cn(
                "num h-9 text-sm focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent",
                off && "cursor-not-allowed opacity-30",
                isStart || isEnd ? "rounded-lg bg-ink font-semibold text-bg" : inside ? "bg-accent-soft" : "rounded-lg hover:bg-ink/5 dark:hover:bg-white/10",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * One calendar for both dates: click the start, then the end. Arrows move a day or a week, Home and End
 * the week, Page Up and Down a month (with Shift, a year), Enter picks. The end can't be before the start.
 */
/** `min` and `max` keep the picked days inside a span, such as the trip's dates. */
export function DateRangePicker({ id, value, onChange, defaultOpen = false, min, max }: { id: string; value: Range; onChange: (range: Range) => void; defaultOpen?: boolean; min?: string; max?: string }) {
  const t = useTranslations();
  const two = useMediaQuery("(min-width: 640px)", true);
  const [open, setOpen] = useState(defaultOpen);
  const [cursor, setCursor] = useState(() => value.start || min || isoDate(new Date()));
  const [view, setView] = useState(() => startOfMonth(toDate(value.start || cursor)!));
  const [hover, setHover] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, view]);

  const months = two ? [view, addMonths(view, 1)] : [view];
  const first = isoDate(view);
  const last = isoDate(endOfMonth(months.at(-1)!));
  // One day must stay reachable by Tab, whichever months are showing.
  const tabStop = cursor >= first && cursor <= last ? cursor : first;

  const go = (month: Date) => setView(startOfMonth(month));
  const focus = (date: Date) => {
    const next = isoDate(date);
    moveFocus.current = true;
    setCursor(next);
    setHover(next);
    if (next < first) go(date);
    else if (next > last) go(two ? addMonths(date, -1) : date);
  };
  const onKey = (e: React.KeyboardEvent, day: string) => {
    const d = toDate(day)!;
    const weekday = (getDay(d) - weekStartsOn() + 7) % 7;
    const next =
      e.key === "ArrowLeft"
        ? addDays(d, -1)
        : e.key === "ArrowRight"
          ? addDays(d, 1)
          : e.key === "ArrowUp"
            ? addDays(d, -7)
            : e.key === "ArrowDown"
              ? addDays(d, 7)
              : e.key === "Home"
                ? addDays(d, -weekday)
                : e.key === "End"
                  ? addDays(d, 6 - weekday)
                  : e.key === "PageUp"
                    ? e.shiftKey ? addYears(d, -1) : addMonths(d, -1)
                    : e.key === "PageDown"
                      ? e.shiftKey ? addYears(d, 1) : addMonths(d, 1)
                      : null;
    if (!next) return;
    e.preventDefault();
    focus(next);
  };
  const pick = (day: string) => {
    setCursor(day);
    onChange(pickDay(value, day));
  };

  const thisYear = new Date().getFullYear();
  // Years to jump to: the allowed span when there is one, otherwise around today.
  const from = Math.min(min ? Number(min.slice(0, 4)) : thisYear - 15, view.getFullYear());
  const to = Math.max(max ? Number(max.slice(0, 4)) : thisYear + 20, view.getFullYear());
  const length = lengthText(value.start || null, value.end || null);

  return (
    <div ref={root} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button id={id} variant="secondary" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 justify-start font-normal">
          <CalendarDays />
          <span className="truncate">{value.start ? (value.end ? fmtRange(value.start, value.end) : t("datePicker.pickEnd", { start: fmtRange(value.start, value.start) })) : t("common.pickDates")}</span>
        </Button>
        {(value.start || value.end) && (
          <Button variant="ghost" size="sm" onClick={() => onChange({ start: "", end: "" })}>
            {t("datePicker.clear")}
          </Button>
        )}
      </div>
      <p className="num min-h-4 text-xs text-muted" aria-live="polite">
        {length}
      </p>
      {open && (
        <div className="rounded-xl border border-border bg-surface p-3" onPointerLeave={() => setHover("")}>
          <div className="mb-2 flex items-center gap-2">
            <Button variant="ghost" size="icon-sm" aria-label={t("datePicker.previousMonth")} onClick={() => go(addMonths(view, -1))}>
              <ChevronLeft />
            </Button>
            <NativeSelect aria-label={t("common.month")} value={view.getMonth()} onChange={(e) => go(new Date(view.getFullYear(), Number(e.target.value), 1))} className="flex-1">
              {monthNames().map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label={t("common.year")} value={view.getFullYear()} onChange={(e) => go(new Date(Number(e.target.value), view.getMonth(), 1))} className="w-28">
              {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </NativeSelect>
            <Button variant="ghost" size="icon-sm" aria-label={t("datePicker.nextMonth")} onClick={() => go(addMonths(view, 1))}>
              <ChevronRight />
            </Button>
          </div>
          <div className="flex justify-center gap-4">
            {months.map((m) => (
              <Month key={isoDate(m)} month={m} range={value} hover={hover} cursor={tabStop} onPick={pick} onHover={setHover} onKey={onKey} min={min} max={max} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
