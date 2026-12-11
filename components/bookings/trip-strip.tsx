"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { BookingType } from "@/lib/types";
import type { BookingView } from "@/lib/booking-view";
import type { Gap } from "@/lib/booking-gaps";
import { bookingGroup } from "@/lib/booking-model";
import { fmtDate } from "@/lib/dates";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { timelineTicks } from "@/lib/route-ticks";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/** Signed calendar days from one ISO date to another. */
const diff = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/** Days (with the hour as a fraction) from the strip's first day to a local time. */
const offset = (start: string, local: string | null | undefined, hourDefault = 0) => {
  if (!local) return null;
  const d = diff(start, local.slice(0, 10));
  const h = local.length >= 16 ? Number(local.slice(11, 13)) + Number(local.slice(14, 16)) / 60 : hourDefault;
  return d + h / 24;
};

const HATCH = "repeating-linear-gradient(135deg, var(--danger-soft) 0 5px, transparent 5px 10px)";

/**
 * The trip on one line: transport at its departure time, stays as bars from check-in to check-out, and
 * gaps hatched in red (click to add the booking). Ticks thin out like the Route timeline's.
 */
export function TripStrip({ start, end, views, gaps, today, onGap, onOpen }: { start: string; end: string; views: BookingView[]; gaps: Gap[]; today: string; onGap: (gap: Gap) => void; onOpen: (v: BookingView) => void }) {
  const tx = useTranslations();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = Math.max(1, diff(start, end) + 1);
  const pct = (d: number) => `${Math.min(100, Math.max(0, (d / total) * 100))}%`;
  const ticks = width ? timelineTicks({ start, total, width, zoom: 1 }) : [];
  const live = views.filter((v) => v.booking.status !== "cancelled");
  const moves = live.filter((v) => bookingGroup(v.booking.type) === "transport").flatMap((v) => {
    const at = offset(start, v.booking.start_at, 12);
    return at == null || at < 0 || at > total ? [] : [{ v, at }];
  });
  const stays = live.filter((v) => bookingGroup(v.booking.type) === "stays").flatMap((v) => {
    const a = offset(start, v.booking.start_at, 14);
    const b = offset(start, v.booking.end_at, 12) ?? (a != null ? a + 1 : null);
    return a == null || b == null || b <= 0 || a >= total ? [] : [{ v, a: Math.max(0, a), b: Math.min(total, b) }];
  });
  const todayAt = today >= start && today <= end ? diff(start, today) : null;
  const tip = (v: BookingView) => [v.booking.title, v.booking.start_at ? fmtDate(v.booking.start_at.slice(0, 10), "d MMM") : null, v.booking.start_at?.slice(11, 16)].filter(Boolean).join(" · ");

  return (
    <section className="card px-4 pb-3 pt-4" aria-label={tx("bookings.strip.title")}>
      <div ref={box} className="relative">
        <div className="relative h-5 text-[10px] text-muted" aria-hidden>
          {ticks.map((t) =>
            t.label ? (
              <span key={t.day} className="num absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pct(t.day + 0.5) }}>
                {t.label}
              </span>
            ) : null,
          )}
        </div>
        <div className="relative flex flex-col gap-1.5">
          {/* Day grid */}
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {ticks.map((t) => (
              <span key={t.day} className="absolute inset-y-0 w-px bg-border/70" style={{ left: pct(t.day) }} />
            ))}
          </div>
          <Lane label={tx("bookings.groups.transport")}>
            {gaps.flatMap((g) => {
              if (g.kind !== "leg" || !g.date) return [];
              const at = diff(start, g.date);
              if (at < 0 || at >= total) return [];
              return [
                <Tooltip key={g.key} content={tx("bookings.strip.legGap", { title: g.title })}>
                  <button type="button" onClick={() => onGap(g)} className="absolute inset-y-0.5 rounded-md border border-danger/60" style={{ left: pct(at), width: pct(1), minWidth: 10, background: HATCH }} aria-label={tx("bookings.strip.legGapLabel", { title: g.title })} />
                </Tooltip>,
              ];
            })}
            {moves.map(({ v, at }) => {
              const Icon = (BOOKING_TYPE_META[v.booking.type as BookingType] ?? BOOKING_TYPE_META.other).icon;
              return (
                <Tooltip key={v.booking.id} content={tip(v)}>
                  <button type="button" onClick={() => onOpen(v)} className={cn("absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-border bg-surface shadow-sm hover:border-accent", v.booking.status === "pending" && "border-dashed")} style={{ left: pct(at) }} aria-label={tip(v)}>
                    <Icon className="size-3.5 text-accent" />
                  </button>
                </Tooltip>
              );
            })}
          </Lane>
          <Lane label={tx("bookings.groups.stays")}>
            {gaps.flatMap((g) => {
              if (g.kind !== "stay") return [];
              const a = diff(start, g.date) + 0.5;
              const b = diff(start, g.end) + 0.5;
              return [
                <Tooltip key={g.key} content={tx("bookings.strip.stayGap", { title: g.title, detail: g.detail })}>
                  <button type="button" onClick={() => onGap(g)} className="absolute inset-y-0.5 rounded-md border border-danger/60" style={{ left: pct(a), width: pct(b - a), background: HATCH }} aria-label={tx("bookings.strip.stayGapLabel", { title: g.title, detail: g.detail })} />
                </Tooltip>,
              ];
            })}
            {stays.map(({ v, a, b }) => (
              <Tooltip key={v.booking.id} content={tip(v)}>
                <button type="button" onClick={() => onOpen(v)} className={cn("absolute inset-y-0.5 truncate rounded-md bg-visited/80 px-1.5 text-start text-[10px] font-medium leading-5 text-white hover:bg-visited", v.booking.status === "pending" && "bg-visited/40")} style={{ left: pct(a), width: pct(b - a) }} aria-label={tip(v)}>
                  {v.booking.title}
                </button>
              </Tooltip>
            ))}
          </Lane>
          {todayAt != null ? <span className="pointer-events-none absolute -top-1 bottom-0 w-0.5 rounded-full bg-accent" style={{ left: pct(todayAt + 0.5) }} title={tx("common.today")} aria-hidden /> : null}
        </div>
      </div>
    </section>
  );
}

function Lane({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="relative h-7 rounded-lg bg-surface-2/70" role="group" aria-label={label}>
      {children}
    </div>
  );
}
