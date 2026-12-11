"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import type { ItineraryDay } from "@/lib/types";
import { fromMinutes, toMinutes, type PlanEntry } from "@/lib/day-plan";
import type { Connector } from "@/lib/day-schedule";
import { ITEM_KIND_META } from "@/lib/item-icons";
import { fmtDate, todayIso } from "@/lib/dates";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";

const PX_PER_MIN = 0.8;
const SNAP = 15;
const snap = (m: number) => Math.round(m / SNAP) * SNAP;

type Drag = { key: string; mode: "move" | "resize"; x: number; y: number; dayIndex: number; start: number; end: number; moved: boolean };
type Ghost = { key: string; dayIndex: number; start: number; end: number };

/** The length a block is drawn with: its own, else 30 minutes. */
const blockEnd = (e: PlanEntry, s: number) => (e.end && toMinutes(e.end) > s ? toMinutes(e.end) : s + 30);

/**
 * Days as columns and hours as rows: a week at a time (three days on a phone). Blocks take their category's
 * colour; travel between them is a hatched gap. Drag a block to move it (15-minute steps, onto another day too),
 * drag its bottom edge to change how long it lasts, click it to edit. Bookings are locked.
 */
export function CalendarView({
  days,
  plans,
  connectors,
  dayLabel,
  selected,
  onSelect,
  onMove,
  renderEditor,
}: {
  days: ItineraryDay[];
  plans: Map<string, PlanEntry[]>;
  connectors: (dayId: string) => Map<string, Connector> | undefined;
  dayLabel: (d: ItineraryDay) => string | null;
  selected: string | null;
  onSelect: (dayId: string) => void;
  /** A block dropped somewhere new: its day and times. */
  onMove: (entry: PlanEntry, fromDayId: string, toDayId: string, start: string, end: string | null) => void;
  renderEditor: (entry: PlanEntry, close: () => void) => React.ReactNode;
}) {
  const t = useTranslations();
  const small = !useMediaQuery("(min-width: 768px)", true);
  const perPage = small ? 3 : 7;
  const startIndex = Math.max(0, days.findIndex((d) => d.id === selected));
  const [page, setPage] = useState<{ per: number; first: number } | null>(null);
  const first = page && page.per === perPage ? page.first : Math.floor(startIndex / perPage) * perPage;
  const shown = days.slice(first, first + perPage);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const columns = useRef<(HTMLDivElement | null)[]>([]);
  const today = todayIso();

  const range = useMemo(() => {
    let lo = 7 * 60;
    let hi = 24 * 60;
    for (const d of shown)
      for (const e of plans.get(d.id) ?? []) {
        if (!e.start) continue;
        const s = toMinutes(e.start);
        lo = Math.min(lo, Math.floor(s / 60) * 60);
        hi = Math.max(hi, Math.ceil(blockEnd(e, s) / 60) * 60);
      }
    return { lo, hi: Math.min(hi, 24 * 60) };
  }, [shown, plans]);
  const height = (range.hi - range.lo) * PX_PER_MIN;
  const hours: number[] = [];
  for (let h = range.lo; h < range.hi; h += 60) hours.push(h);

  const columnAt = (x: number) => {
    const i = columns.current.findIndex((c) => {
      const r = c?.getBoundingClientRect();
      return r && x >= r.left && x <= r.right;
    });
    return i;
  };

  const down = (e: React.PointerEvent, entry: PlanEntry, dayIndex: number, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const s = toMinutes(entry.start!);
    setDrag({ key: entry.key, mode, x: e.clientX, y: e.clientY, dayIndex, start: s, end: blockEnd(entry, s), moved: false });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    const delta = snap(dy / PX_PER_MIN);
    if (drag.mode === "resize") {
      setGhost({ key: drag.key, dayIndex: drag.dayIndex, start: drag.start, end: Math.max(drag.start + SNAP, Math.min(24 * 60 - 1, drag.end + delta)) });
    } else {
      const len = drag.end - drag.start;
      const start = Math.max(0, Math.min(24 * 60 - len, snap(drag.start + delta)));
      const col = columnAt(e.clientX);
      setGhost({ key: drag.key, dayIndex: col >= 0 ? col : drag.dayIndex, start, end: start + len });
    }
  };
  const up = (entry: PlanEntry, fromDay: ItineraryDay) => {
    const d = drag;
    const g = ghost;
    setDrag(null);
    setGhost(null);
    if (!d) return;
    if (!d.moved) {
      if (!entry.locked && !entry.booking) setEditing(entry.key);
      return;
    }
    if (!g) return;
    const to = shown[g.dayIndex] ?? fromDay;
    if (to.id === fromDay.id && g.start === d.start && g.end === d.end) return;
    onMove(entry, fromDay.id, to.id, fromMinutes(g.start), d.mode === "resize" || entry.end ? fromMinutes(g.end) : null);
  };

  return (
    <div className="card overflow-hidden" data-testid="calendar-view">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="icon" aria-label={t("itinerary.calendarView.previous")} disabled={first === 0} onClick={() => setPage({ per: perPage, first: Math.max(0, first - perPage) })}>
          <ChevronLeft />
        </Button>
        <p className="text-sm font-medium tabular-nums">
          {shown[0]?.date ? fmtDate(shown[0].date, "dd MMM") : t("itinerary.day.number", { number: shown[0]?.day_number ?? "" })} – {shown.at(-1)?.date ? fmtDate(shown.at(-1)!.date!, "dd MMM") : t("itinerary.day.number", { number: shown.at(-1)?.day_number ?? "" })}
        </p>
        <Button variant="ghost" size="icon" aria-label={t("itinerary.calendarView.next")} disabled={first + perPage >= days.length} onClick={() => setPage({ per: perPage, first: first + perPage })}>
          <ChevronRight />
        </Button>
      </div>
      <div className="grid" style={{ gridTemplateColumns: `3rem repeat(${shown.length}, minmax(0, 1fr))` }}>
        {/* Column heads */}
        <div className="border-b border-border" />
        {shown.map((d) => {
          const untimed = (plans.get(d.id) ?? []).filter((e) => !e.start);
          return (
            <button key={d.id} type="button" onClick={() => onSelect(d.id)} className={cn("min-w-0 border-b border-l border-border px-1.5 py-2 text-left", selected === d.id && "bg-accent-soft")}>
              <span className={cn("block text-[11px] font-semibold uppercase tabular-nums", d.date === today ? "text-accent" : "text-muted")}>
                {d.date ? fmtDate(d.date, small ? "EEE dd" : "EEE dd MMM") : t("itinerary.day.number", { number: d.day_number })}
              </span>
              <span className="block truncate text-xs font-medium">
                {t("itinerary.day.number", { number: d.day_number })}
                {dayLabel(d) ? ` · ${dayLabel(d)}` : ""}
              </span>
              {untimed.length > 0 && <span className="mt-1 block truncate text-[10px] text-muted">{t("itinerary.calendarView.withoutTime", { untimedCount: untimed.length })}</span>}
            </button>
          );
        })}
        {/* Hours */}
        <div className="relative" style={{ height }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-muted" style={{ top: (h - range.lo) * PX_PER_MIN }}>
              {h > range.lo ? fromMinutes(h) : ""}
            </span>
          ))}
        </div>
        {shown.map((d, dayIndex) => {
          const entries = plans.get(d.id) ?? [];
          const conns = connectors(d.id);
          let prevEnd: number | null = null;
          return (
            <div
              key={d.id}
              ref={(el) => {
                columns.current[dayIndex] = el;
              }}
              className="relative border-l border-border"
              style={{ height, backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${60 * PX_PER_MIN}px)` }}
            >
              {entries.map((e) => {
                if (!e.start) return null;
                const s = toMinutes(e.start);
                const end = blockEnd(e, s);
                const travel = conns?.get(e.key)?.minutes;
                const gap = travel && prevEnd !== null ? { top: (prevEnd - range.lo) * PX_PER_MIN, h: travel * PX_PER_MIN } : null;
                prevEnd = end;
                const g = ghost?.key === e.key ? ghost : null;
                const top = ((g ? g.start : s) - range.lo) * PX_PER_MIN;
                const h = Math.max(18, ((g ? g.end - g.start : end - s) * PX_PER_MIN));
                const meta = ITEM_KIND_META[e.kind];
                const locked = e.locked || Boolean(e.booking);
                const block = (
                  <div
                    onPointerDown={locked ? undefined : (ev) => down(ev, e, dayIndex, "move")}
                    onPointerMove={locked ? undefined : move}
                    onPointerUp={locked ? undefined : () => up(e, d)}
                    onPointerCancel={() => {
                      setDrag(null);
                      setGhost(null);
                    }}
                    title={locked ? tr("itinerary.calendarView.bookingTitle", { time: `${e.start}${e.end ? `–${e.end}` : ""}`, title: e.title }) : `${e.start}${e.end ? `–${e.end}` : ""} ${e.title}`}
                    className={cn(
                      "absolute inset-x-0.5 z-10 overflow-hidden rounded-md px-1.5 py-0.5 text-[11px] leading-tight text-white shadow-sm",
                      locked ? "cursor-default opacity-90" : "cursor-grab touch-none active:cursor-grabbing",
                      g && "z-30 opacity-80 ring-2 ring-ink/40",
                    )}
                    style={{ top, height: h, background: meta.color, ...(g && g.dayIndex !== dayIndex ? { transform: `translateX(${(g.dayIndex - dayIndex) * 100}%)` } : {}) }}
                    data-testid="calendar-block"
                  >
                    <span className="flex items-center gap-1 font-semibold tabular-nums">
                      {locked && <Lock className="size-2.5 shrink-0" aria-label={t("itinerary.calendarView.locked")} />}
                      {fromMinutes(g ? g.start : s)}
                    </span>
                    <span className="line-clamp-2 wrap-break-word">{e.title}</span>
                    {!locked && (
                      <span
                        onPointerDown={(ev) => down(ev, e, dayIndex, "resize")}
                        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                        aria-label={t("itinerary.calendarView.resize")}
                      />
                    )}
                  </div>
                );
                return (
                  <div key={e.key}>
                    {gap && (
                      <span
                        className="absolute inset-x-1 rounded-sm opacity-50"
                        style={{ top: gap.top, height: gap.h, background: "repeating-linear-gradient(135deg, var(--muted) 0 2px, transparent 2px 6px)" }}
                        title={t("itinerary.calendarView.minTravel", { travel: travel ?? 0 })}
                        aria-hidden
                      />
                    )}
                    <Popover open={editing === e.key} onOpenChange={(o) => !o && setEditing(null)}>
                      <PopoverAnchor asChild>{block}</PopoverAnchor>
                      <PopoverContent align="start" side="right" className="w-[min(30rem,calc(100vw-2rem))] p-3">
                        {renderEditor(e, () => setEditing(null))}
                      </PopoverContent>
                    </Popover>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
