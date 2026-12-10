"use client";
import { offsetMinutesAt } from "@/lib/timezones";
import { cn } from "@/lib/utils";

/** Hours, minutes and seconds of a moment on the wall clock of a zone (DST included). */
export function wallClock(tz: string, now: Date) {
  const local = new Date(now.getTime() + offsetMinutesAt(tz, now) * 60_000);
  return { h: local.getUTCHours(), m: local.getUTCMinutes(), s: local.getUTCSeconds() };
}

/** Night on the face: 20:00 to 06:00 local. */
export const isNight = (h: number) => h >= 20 || h < 6;

const TICKS = Array.from({ length: 60 }, (_, i) => i);

/**
 * A round clock face for one zone. The hands are set from the zone's wall time on every tick: the hour and
 * minute hands move a little each second, the second hand ticks like a quartz clock. Dark at night there.
 */
export function AnalogClock({ tz, now, size = 104, label }: { tz: string; now: Date; size?: number; label: string }) {
  const { h, m, s } = wallClock(tz, now);
  const night = isNight(h);
  const hourDeg = (h % 12) * 30 + m * 0.5 + s / 120;
  const minuteDeg = m * 6 + s * 0.1;
  const secondDeg = s * 6;
  const face = night ? "var(--ink)" : "var(--surface)";
  const hand = night ? "var(--bg)" : "var(--ink)";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={label} className={cn("shrink-0 drop-shadow-[0_2px_6px_rgb(0_0_0/0.08)]")}>
      <circle cx="50" cy="50" r="48" fill={face} stroke="var(--border)" strokeWidth="1.5" />
      {TICKS.map((i) => {
        const major = i % 5 === 0;
        const quarter = i % 15 === 0;
        return (
          <line
            key={i}
            x1="50"
            y1={quarter ? 6.5 : 6}
            x2="50"
            y2={quarter ? 14 : major ? 11.5 : 8.5}
            stroke={hand}
            strokeOpacity={major ? 0.85 : 0.3}
            strokeWidth={quarter ? 2.6 : major ? 1.6 : 0.8}
            strokeLinecap="round"
            transform={`rotate(${i * 6} 50 50)`}
          />
        );
      })}
      <line x1="50" y1="56" x2="50" y2="27" stroke={hand} strokeWidth="4.2" strokeLinecap="round" transform={`rotate(${hourDeg} 50 50)`} />
      <line x1="50" y1="57" x2="50" y2="15" stroke={hand} strokeWidth="2.8" strokeLinecap="round" transform={`rotate(${minuteDeg} 50 50)`} />
      <g transform={`rotate(${secondDeg} 50 50)`}>
        <line x1="50" y1="62" x2="50" y2="12" stroke="var(--accent)" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="50" cy="12" r="1.6" fill="var(--accent)" />
      </g>
      <circle cx="50" cy="50" r="3.2" fill="var(--accent)" />
      <circle cx="50" cy="50" r="1.2" fill={face} />
    </svg>
  );
}
