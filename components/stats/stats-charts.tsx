"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, CalendarRange } from "lucide-react";
import type { Calendar, TimelineYear, YearFilter } from "@/lib/stats";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";

const axisTick = { fill: "var(--muted)", fontSize: 12 };

function TimelineTooltip({ active, payload }: { active?: boolean; payload?: { payload?: TimelineYear }[] }) {
  const t = useTranslations();
  const y = payload?.[0]?.payload;
  if (!active || !y) return null;
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium">{y.year}</p>
      <p>
        <span className="text-muted">{t("stats.daysOnRoad")} </span>
        <span className="num font-medium">{y.completedDays}</span>
        {y.plannedDays > 0 && <span className="text-muted"> {t("stats.plusPlanned", { count: y.plannedDays })}</span>}
      </p>
      <p className="text-muted">
        {tr("units.trips", { count: y.trips })} · {tr("units.countries", { count: y.countries })} · {tr("units.cities", { count: y.cities })}
      </p>
    </div>
  );
}

/** Days on the road per year: completed solid, planned hatched. */
export function TripsTimeline({ data, selected }: { data: TimelineYear[]; selected: YearFilter }) {
  const t = useTranslations();
  const reduce = useReducedMotion();
  if (!data.some((d) => d.completedDays || d.plannedDays)) return null;
  return (
    <section className="card p-5" aria-label={t("stats.tripsPerYear")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <BarChart3 className="size-5 text-accent" /> {t("stats.tripsPerYear")}
        </h2>
        <div className="flex gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-visited" /> {t("stats.completed")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-planned" style={{ background: "repeating-linear-gradient(135deg, var(--planned) 0 2px, transparent 2px 4px)" }} /> {t("stats.planned")}
          </span>
        </div>
      </div>
      <div style={{ height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <pattern id="stats-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="var(--planned)" fillOpacity={0.18} />
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--planned)" strokeWidth={2.5} />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip content={<TimelineTooltip />} cursor={{ fill: "var(--surface-2)" }} />
            <Bar dataKey="completedDays" name="Completed" stackId="d" fill="var(--visited)" isAnimationActive={!reduce} fillOpacity={1} />
            <Bar dataKey="plannedDays" name="Planned" stackId="d" fill="url(#stats-hatch)" stroke="var(--planned)" strokeWidth={1} radius={[6, 6, 0, 0]} isAnimationActive={!reduce} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {selected !== "all" && <p className="mt-2 text-xs text-muted">{t("stats.chartNote", { selected })}</p>}
    </section>
  );
}

/** A GitHub-style grid of days: completed trips solid, planned ones lighter. */
export function CalendarHeatmap({ cal, yearLabel }: { cal: Calendar; yearLabel: string }) {
  const t = useTranslations();
  const any = cal.months.some((m) => m.completed || m.planned);
  return (
    <section className="card p-5" aria-label={t("stats.calendar")}>
      <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold">
        <CalendarRange className="size-5 text-accent" /> {t("stats.daysOnRoad")}
      </h2>
      <p className="mb-4 text-sm text-muted">{yearLabel === tr("common.allTime") ? t("stats.last12Months") : yearLabel}</p>
      <div className="overflow-x-auto pb-1">
        <div className="inline-grid grid-flow-col gap-[3px]" style={{ gridTemplateRows: "repeat(7, 12px)" }}>
          {cal.weeks.flat().map((c) => {
            const d = c.day;
            const label = d ? `${fmtDate(c.date)} · ${d.tripTitle}${d.place ? ` · ${d.place}` : ""}${d.phase === "planned" ? " (planned)" : ""}` : fmtDate(c.date);
            return (
              <span
                key={c.date}
                title={c.inRange ? label : undefined}
                aria-label={c.inRange && d ? label : undefined}
                className={cn("size-3 rounded-[3px]", !c.inRange && "opacity-0", !d && "bg-surface-2 outline outline-1 -outline-offset-1 outline-border")}
                style={d ? { background: d.phase === "completed" ? "var(--visited)" : "color-mix(in srgb, var(--planned) 45%, transparent)" } : undefined}
              />
            );
          })}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
        {cal.months.map((m) => (
          <div key={m.key} className={cn("rounded-lg px-2 py-1.5 text-center", m.completed || m.planned ? "bg-surface-2" : "")}>
            <p className="text-[11px] text-muted">{m.label}</p>
            <p className="num text-sm font-semibold">{m.completed || (m.planned ? "" : "—")}</p>
            {m.planned > 0 && <p className="num text-[11px] text-muted">{tr("stats.plusPlanned", { count: m.planned })}</p>}
          </div>
        ))}
      </div>
      {!any && <p className="mt-3 text-sm text-muted">{t("stats.noTripDays")}</p>}
    </section>
  );
}
