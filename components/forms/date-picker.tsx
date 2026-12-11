"use client";
import { useEffect, useRef, useState } from "react";
import { addMonths, endOfMonth, startOfMonth } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { fmtDate, fmtRange, isoDate, toDate, todayIso } from "@/lib/dates";
import { monthNames } from "@/lib/format";
import { NativeSelect } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMediaQuery } from "@/hooks/use-media-query";
import { dayForKey, Month, pickDay, type Range } from "./date-range-picker";

/** The calendar inside both pickers: month arrows, one or two months, keyboard moves. */
function Calendar({ range, onPick, months: count, min, max, start }: { range: Range; onPick: (day: string) => void; months: 1 | 2; min?: string; max?: string; start: string }) {
  const t = useTranslations();
  const [view, setView] = useState(() => startOfMonth(toDate(start)!));
  const [cursor, setCursor] = useState(start);
  const [hover, setHover] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, view]);
  const months = count === 2 ? [view, addMonths(view, 1)] : [view];
  const first = isoDate(view);
  const last = isoDate(endOfMonth(months.at(-1)!));
  const tabStop = cursor >= first && cursor <= last ? cursor : first;
  const onKey = (e: React.KeyboardEvent, day: string) => {
    if (e.key === "Enter" || e.key === " ") return;
    const next = dayForKey(e, day);
    if (!next) return;
    e.preventDefault();
    const iso = isoDate(next);
    moveFocus.current = true;
    setCursor(iso);
    setHover(iso);
    if (iso < first) setView(startOfMonth(next));
    else if (iso > last) setView(startOfMonth(count === 2 ? addMonths(next, -1) : next));
  };
  // Years to jump to: the allowed range when there is one, otherwise far enough back for birth dates.
  const thisYear = new Date().getFullYear();
  const from = Math.min(min ? Number(min.slice(0, 4)) : thisYear - 100, view.getFullYear());
  const to = Math.max(max ? Number(max.slice(0, 4)) : thisYear + 20, view.getFullYear());
  const go = (month: Date) => setView(startOfMonth(month));
  return (
    <div ref={root} className="relative" onPointerLeave={() => setHover("")}>
      <div className="mb-2 flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" aria-label={t("datePicker.previousMonth")} onClick={() => go(addMonths(view, -1))}>
          <ChevronLeft />
        </Button>
        <NativeSelect aria-label={t("common.month")} value={view.getMonth()} onChange={(e) => go(new Date(view.getFullYear(), Number(e.target.value), 1))} className="min-w-0 flex-1">
          {monthNames().map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label={t("common.year")} value={view.getFullYear()} onChange={(e) => go(new Date(Number(e.target.value), view.getMonth(), 1))} className="w-24 shrink-0">
          {Array.from({ length: to - from + 1 }, (_, i) => to - i).map((y) => (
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
          <Month key={isoDate(m)} month={m} range={range} hover={hover} cursor={tabStop} onPick={(d) => (setCursor(d), onPick(d))} onHover={setHover} onKey={onKey} min={min} max={max} />
        ))}
      </div>
    </div>
  );
}

/**
 * The app's date picker: a button with the date that opens a calendar. `note` is shown beside the date,
 * such as "Day 3 · Moscow"; `marks` are dates worth a dot, such as the trip's days.
 */
export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  note,
  className,
  clearable,
  disabled,
  invalid,
  pattern = "EEE, d MMM yyyy",
  placeholder,
  triggerRef,
  onOpenChange,
  autoFocus,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedby,
}: {
  id?: string;
  value: string;
  onChange: (date: string) => void;
  min?: string;
  max?: string;
  note?: React.ReactNode;
  className?: string;
  /** Offers "Clear" for a date that may be left empty. */
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** The date-fns pattern of the date on the button; leave out for "Mon, 8 Dec 2026", or pass "" for the format chosen in Settings. */
  pattern?: string;
  placeholder?: string;
  triggerRef?: React.Ref<HTMLButtonElement>;
  onOpenChange?: (open: boolean) => void;
  autoFocus?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("datePicker");
  const [open, setOpen_] = useState(false);
  const setOpen = (o: boolean) => (setOpen_(o), onOpenChange?.(o));
  const start = value || (max && isoDate(new Date()) > max ? max : min && isoDate(new Date()) < min ? min : isoDate(new Date()));
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
          data-slot="date-trigger"
          className={cn("w-full min-w-0 justify-start px-3 font-normal aria-invalid:border-danger", className)}
        >
          <CalendarDays className="text-muted" />
          <span className={cn("truncate", !value && "text-muted/80")}>{value ? fmtDate(value, pattern || undefined) : (placeholder ?? t("placeholder"))}</span>
          {note && <span className="ms-auto truncate ps-2 text-xs text-muted">{note}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <Calendar
          key={open ? start : "closed"}
          range={{ start: value, end: value }}
          months={1}
          min={min}
          max={max}
          start={start}
          onPick={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
        <div className="mt-2 flex justify-end gap-1">
          {clearable && value && (
            <Button variant="ghost" size="sm" onClick={() => (onChange(""), setOpen(false))}>
              {t("clear")}
            </Button>
          )}
          <Button variant="ghost" size="sm" disabled={Boolean((min && todayIso() < min) || (max && todayIso() > max))} onClick={() => (onChange(isoDate(new Date())), setOpen(false))}>
            {t("today")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A date range in a popover: click the start, then the end. For filters and toolbars. */
export function DateRangeField({ value, onChange, min, max, placeholder, className }: { value: Range; onChange: (r: Range) => void; min?: string; max?: string; placeholder?: string; className?: string }) {
  const t = useTranslations();
  const two = useMediaQuery("(min-width: 640px)", true);
  const [open, setOpen] = useState(false);
  const label = value.start ? (value.end ? fmtRange(value.start, value.end) : t("common.fromDate", { date: fmtDate(value.start) })) : (placeholder ?? t("datePicker.anyDates"));
  return (
    <div className={cn("relative flex", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="secondary" aria-label={t("datePicker.datesLabel", { label })} className="w-full min-w-0 justify-start pe-8 font-normal">
            <CalendarDays />
            <span className="truncate">{label}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-3">
          <Calendar
            key={open ? "open" : "closed"}
            range={value}
            months={two ? 2 : 1}
            min={min}
            max={max}
            start={value.start || min || isoDate(new Date())}
            onPick={(d) => {
              const next = pickDay(value, d);
              onChange(next);
              if (next.end) setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {(value.start || value.end) && (
        <button type="button" onClick={() => onChange({ start: "", end: "" })} aria-label={t("datePicker.clearDates")} className="absolute end-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-ink/5">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}
