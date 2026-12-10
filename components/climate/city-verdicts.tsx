"use client";
import { CloudOff, CloudRain, CloudSun, Sunrise, Thermometer } from "lucide-react";
import { CLIMATE_LABEL, climateForStay, climateKey, verdictForStay, verdictReason, type ClimateStop } from "@/lib/climate";
import { daylight, formatDuration, midStay } from "@/lib/daylight";
import { formatLocalTime } from "@/lib/timezones";
import { useClimate } from "@/hooks/use-climate";
import { Skeleton } from "@/components/ui/misc";
import { VerdictChip } from "./verdict-chip";
import { fmtTemp } from "@/lib/format";

/** Sunrise to sunset on the middle day of the stay, in the city's own time when its zone is known. */
function DaylightLine({ stop }: { stop: ClimateStop }) {
  const day = midStay(stop.arrive, stop.depart);
  if (!day) return null;
  const d = daylight(stop.lat, stop.lng, day);
  const times = d.sunrise && d.sunset && stop.tz ? `${formatLocalTime(stop.tz, d.sunrise)}–${formatLocalTime(stop.tz, d.sunset)}` : null;
  return (
    <span className="inline-flex items-center gap-1">
      <Sunrise className="size-3.5 text-muted" />
      {d.minutes === 0 ? "Polar night" : d.minutes === 1440 ? "Midnight sun" : `${formatDuration(d.minutes)} daylight`}
      {times && <span className="text-muted">({times})</span>}
    </span>
  );
}

/** Country overview: typical numbers per city for its stay dates, with the verdict as a badge next to them. */
export function CityVerdicts({ stops }: { stops: ClimateStop[] }) {
  const { data, loading, failed } = useClimate(stops);
  if (!stops.length) return null;
  return (
    <section className="card p-5" aria-label="Climate on your dates">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <CloudSun className="size-5 text-accent" /> Climate on your dates
      </h2>
      <p className="mb-3 mt-0.5 text-xs text-muted">{CLIMATE_LABEL}</p>
      {loading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {stops.map((s) => {
            const months = data[climateKey(s.lat, s.lng)];
            const v = months ? verdictForStay(months, s.arrive, s.depart) : null;
            const n = months ? climateForStay(months, s.arrive, s.depart) : null;
            return (
              <li key={`${s.name}-${s.arrive}`} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{s.name}</span>
                  {v ? (
                    <VerdictChip verdict={v.verdict} size="sm" title={verdictReason(v.month)} />
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                      <CloudOff className="size-3.5" /> {failed ? "Unavailable" : "No dates"}
                    </span>
                  )}
                </div>
                {(n || s.arrive || s.depart) && (
                  <p className="num flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {n && (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <Thermometer className="size-3.5 text-muted" /> {fmtTemp(n.tmin, { unit: false })} to {fmtTemp(n.tmax)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CloudRain className="size-3.5 text-muted" /> {n.wetDays === 1 ? "≈1 rain or snow day" : `≈${n.wetDays} rain or snow days`}
                        </span>
                      </>
                    )}
                    <DaylightLine stop={s} />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
