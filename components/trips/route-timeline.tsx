"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { differenceInCalendarDays } from "date-fns";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtShort, fmtRange, toDate, todayIso } from "@/lib/dates";
import { timelineTicks } from "@/lib/route-ticks";
import type { CountryStop } from "@/lib/route-view";
import { GEO_STATUS_META } from "@/lib/status";

const gap = (from: string, to: string) => differenceInCalendarDays(toDate(to)!, toDate(from)!);

/**
 * Countries as a date bar across the trip. Zoom with ctrl+wheel, a pinch or the buttons; scroll sideways
 * once zoomed. A segment shows its flag only when it is wide enough; clicking one finds it in the list.
 */
export function RouteTimeline({ stops, onSelect }: { stops: CountryStop[]; onSelect: (stopId: string) => void }) {
  const tx = useTranslations();
  const dated = useMemo(() => stops.filter((s) => s.arrive && s.depart), [stops]);
  const span = useMemo(() => {
    if (!dated.length) return null;
    const start = dated.reduce((min, s) => (s.arrive! < min ? s.arrive! : min), dated[0]!.arrive!);
    const end = dated.reduce((max, s) => (s.depart! > max ? s.depart! : max), dated[0]!.depart!);
    return { start, end, total: gap(start, end) + 1 };
  }, [dated]);
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [zoom, setZoom] = useState(1);
  const [tip, setTip] = useState<{ stop: CountryStop; x: number } | null>(null);
  // The day to keep still while the width changes, and where it was on screen.
  const anchor = useRef<{ share: number; x: number } | null>(null);
  const zoomRef = useRef(1);
  // Never more than 40 pixels a day, and never less than the whole trip.
  const maxZoom = span ? Math.max(1, (span.total * 40) / width) : 1;
  const maxRef = useRef(1);

  useEffect(() => {
    maxRef.current = maxZoom;
    zoomRef.current = zoom;
  }, [maxZoom, zoom]);

  const zoomTo = useRef((next: number, clientX?: number) => {
    const el = scroller.current;
    if (!el) return;
    const clamped = Math.min(maxRef.current, Math.max(1, next));
    const x = clientX === undefined ? el.clientWidth / 2 : clientX - el.getBoundingClientRect().left;
    anchor.current = { share: (el.scrollLeft + x) / Math.max(1, el.scrollWidth), x };
    zoomRef.current = clamped;
    setZoom(clamped);
    setTip(null);
  });

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !anchor.current) return;
    el.scrollLeft = anchor.current.share * el.scrollWidth - anchor.current.x;
    anchor.current = null;
  }, [zoom]);

  const hasSpan = Boolean(span);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(el);
    // Listeners that must be able to stop the browser's own zoom, so they can't be passive.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTo.current(zoomRef.current * Math.exp(-e.deltaY / 200), e.clientX);
    };
    let pinch: { distance: number; zoom: number } | null = null;
    const spread = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const touchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { distance: spread(e), zoom: zoomRef.current };
    };
    const touchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      zoomTo.current((pinch.zoom * spread(e)) / pinch.distance, (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2);
    };
    const touchEnd = () => (pinch = null);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchstart", touchStart, { passive: true });
    el.addEventListener("touchmove", touchMove, { passive: false });
    el.addEventListener("touchend", touchEnd);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchstart", touchStart);
      el.removeEventListener("touchmove", touchMove);
      el.removeEventListener("touchend", touchEnd);
    };
  }, [hasSpan]);

  if (!span) {
    return <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-muted">{tx("trips.route.timelineEmpty")}</p>;
  }

  const inner = width * zoom;
  const perDay = inner / span.total;
  const ticks = timelineTicks({ start: span.start, total: span.total, width: inner, zoom });
  const today = todayIso();
  const todayAt = today >= span.start && today <= span.end ? (gap(span.start, today) + 0.5) * perDay : null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span className="num truncate">
          {fmtRange(span.start, span.end)} · {tr("units.days", { count: span.total })}
        </span>
        <span className="flex shrink-0 gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={tx("common.zoomOut")} disabled={zoom <= 1} onClick={() => zoomTo.current(zoom / 1.6)}>
            <Minus />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={tx("common.zoomIn")} disabled={zoom >= maxZoom} onClick={() => zoomTo.current(zoom * 1.6)}>
            <Plus />
          </Button>
        </span>
      </div>
      <div className="relative">
        <div ref={scroller} className="overflow-x-auto overscroll-x-contain rounded-xl bg-surface-2 ring-1 ring-border" onScroll={() => setTip(null)} onPointerLeave={() => setTip(null)}>
          <div className="relative h-[76px] overflow-hidden" style={{ width: inner }}>
            {ticks.map((t) => (
              <div key={t.day} className="absolute inset-y-0 border-s border-dashed border-border" style={{ left: t.day * perDay }}>
                {t.label && <span className="num absolute start-1 top-0.5 whitespace-nowrap text-[10px] text-muted">{t.label}</span>}
              </div>
            ))}
            {dated.map((s) => {
              const left = gap(span.start, s.arrive!) * perDay;
              const size = Math.max(2, (gap(s.arrive!, s.depart!) + 1) * perDay - 1);
              const meta = GEO_STATUS_META[s.display];
              return (
                <button
                  key={s.id}
                  type="button"
                  // The list below holds the same stops, so a long route is not hundreds of tab stops.
                  tabIndex={dated.length > 15 ? -1 : 0}
                  aria-label={tx("trips.route.stopRange", { name: s.name, from: fmtShort(s.arrive), to: fmtShort(s.depart) })}
                  onClick={() => onSelect(s.id)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setTip({ stop: s, x: left + size / 2 - (scroller.current?.scrollLeft ?? 0) })}
                  onFocus={() => setTip({ stop: s, x: left + size / 2 - (scroller.current?.scrollLeft ?? 0) })}
                  onBlur={() => setTip(null)}
                  className="absolute bottom-2 top-6 flex items-center gap-1 overflow-hidden rounded-md text-xs font-medium text-ink ring-1 ring-black/5 focus-visible:outline-2 focus-visible:outline-accent"
                  style={{ left, width: size, background: size < 8 ? meta.color : meta.soft, borderLeft: size < 8 ? undefined : `3px solid ${meta.color}` }}
                >
                  {size >= 22 && <span className="ps-0.5 text-sm leading-none">{s.flag}</span>}
                  {size >= 90 && <span className="truncate pe-1">{s.name}</span>}
                </button>
              );
            })}
            {todayAt !== null && <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent" style={{ left: todayAt }} aria-label={tx("common.today")} />}
          </div>
        </div>
        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute -top-7 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1 text-xs font-medium text-bg shadow-lg"
            style={{ left: Math.min(Math.max(tip.x, 80), Math.max(80, width - 80)) }}
          >
            {tip.stop.flag} {tip.stop.name} · {fmtShort(tip.stop.arrive)} – {fmtShort(tip.stop.depart)}
          </div>
        )}
      </div>
    </div>
  );
}
