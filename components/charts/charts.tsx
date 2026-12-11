"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import { fmtShort } from "@/lib/dates";
import type { ExpenseCategory } from "@/lib/types";
import { useReducedMotion } from "@/hooks/use-media-query";

const axisTick = { fill: "var(--muted)", fontSize: 12 };

function ChartTooltip({ active, payload, label, currency, labelFormat }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { fill?: string } }[]; label?: string | number; currency: string; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      {label !== undefined && label !== "" && <p className="mb-1 font-medium">{labelFormat ? labelFormat(String(label)) : label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
          <span className="text-muted">{p.name}</span>
          <span className="num ml-auto font-medium">{formatMoney(Number(p.value ?? 0), currency)}</span>
        </p>
      ))}
    </div>
  );
}

/** Donut of actual spend by category. */
export function CategoryDonut({ data, currency, height = 220, center, empty = "No spending yet" }: { data: { category: ExpenseCategory; value: number }[]; currency: string; height?: number; center?: React.ReactNode; empty?: string }) {
  const reduce = useReducedMotion();
  // The hovered slice takes the centre, so no floating tooltip covers the total.
  const [active, setActive] = useState<number | null>(null);
  const rows = data.filter((d) => d.value > 0).map((d) => ({ name: EXPENSE_CATEGORY_META[d.category].label, value: Math.round(d.value * 100) / 100, fill: EXPENSE_CATEGORY_META[d.category].color }));
  if (!rows.length) return <div className="grid place-items-center text-sm text-muted" style={{ height }}>{empty}</div>;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const hovered = active != null ? rows[active] : null;
  return (
    <div className="relative" style={{ height }} onPointerLeave={() => setActive(null)}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={rows} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="94%" paddingAngle={2} cornerRadius={4} stroke="var(--surface)" strokeWidth={2} isAnimationActive={!reduce} onMouseEnter={(_, i) => setActive(i)} onMouseLeave={() => setActive(null)}>
            {rows.map((r, i) => (
              <Cell key={r.name} fill={r.fill} opacity={active == null || active === i ? 1 : 0.45} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        {hovered ? (
          <div>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
              <span className="size-2 rounded-full" style={{ background: hovered.fill }} />
              {hovered.name}
            </p>
            <p className="num font-display text-lg font-semibold">{formatMoney(hovered.value, currency, { compact: hovered.value >= 10000 })}</p>
            <p className="num text-xs text-muted">{total ? Math.round((hovered.value / total) * 100) : 0}%</p>
          </div>
        ) : (
          center
        )}
      </div>
    </div>
  );
}

export function DonutLegend({ data, currency }: { data: { category: ExpenseCategory; value: number }[]; currency: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ul className="flex flex-col gap-1.5">
      {data
        .filter((d) => d.value > 0)
        .sort((a, b) => b.value - a.value)
        .map((d) => (
          <li key={d.category} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-[3px]" style={{ background: EXPENSE_CATEGORY_META[d.category].color }} />
            <span className="flex-1 text-ink/80">{EXPENSE_CATEGORY_META[d.category].label}</span>
            <span className="num text-xs text-muted">{total ? Math.round((d.value / total) * 100) : 0}%</span>
            <span className="num w-20 text-right font-medium">{formatMoney(d.value, currency, { compact: d.value >= 10000 })}</span>
          </li>
        ))}
    </ul>
  );
}

/** Grouped bars: planned vs actual per country. */
export function PlannedVsActual({ data, currency, height = 280 }: { data: { name: string; flag: string; planned: number; actual: number }[]; currency: string; height?: number }) {
  const t = useTranslations();
  const reduce = useReducedMotion();
  if (!data.length) return <div className="grid place-items-center text-sm text-muted" style={{ height }}>{t("budget.charts.linkExpenses")}</div>;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.map((d) => ({ ...d, label: `${d.flag} ${d.name.length > 10 ? `${d.name.slice(0, 9)}…` : d.name}` }))} barGap={3} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval={0} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width="auto" tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })} />
          <Tooltip cursor={{ fill: "var(--accent-soft)" }} content={<ChartTooltip currency={currency} />} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
          <Bar dataKey="planned" name="Planned" fill="var(--planned)" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={!reduce} />
          <Bar dataKey="actual" name="Spent" fill="var(--visited)" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={!reduce} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Cumulative spend over time. */
export function CumulativeSpend({ data, currency, budget, height = 260 }: { data: { date: string; spent: number }[]; currency: string; budget?: number; height?: number }) {
  const t = useTranslations();
  const reduce = useReducedMotion();
  if (data.length < 1) return <div className="grid place-items-center text-sm text-muted" style={{ height }}>{t("budget.charts.curve")}</div>;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(d: string) => fmtShort(d)} minTickGap={24} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width="auto" tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })} domain={[0, (max: number) => Math.max(max, budget ?? 0) * 1.05]} />
          <Tooltip content={<ChartTooltip currency={currency} labelFormat={(l) => fmtShort(l)} />} />
          <Area type="monotone" dataKey="spent" name={t("budget.charts.spentSoFar")} stroke="var(--accent)" strokeWidth={2.5} fill="url(#spendFill)" isAnimationActive={!reduce} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export type TimelineDatum = { date: string; label: string; dayPlanned: number; daySpent: number; cumPlanned: number; cumSpent: number; ideal: number | null };

function TimelineTooltip({ active, payload, currency }: { active?: boolean; payload?: { payload?: TimelineDatum }[]; currency: string }) {
  const t = useTranslations();
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  const money = (n: number) => formatMoney(n, currency);
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium">{d.label}</p>
      <p className="num flex justify-between gap-4"><span className="text-muted">{tr("budget.charts.plannedThatDay")}</span> {money(d.dayPlanned - d.daySpent)}</p>
      <p className="num flex justify-between gap-4"><span className="text-muted">{tr("budget.charts.spentThatDay")}</span> {money(d.daySpent)}</p>
      <p className="num mt-1 flex justify-between gap-4 border-t border-border pt-1"><span className="text-muted">{tr("budget.charts.committedSoFar")}</span> {money(d.cumPlanned)}</p>
      <p className="num flex justify-between gap-4"><span className="text-muted">{t("cities.list.spentSoFar")}</span> {money(d.cumSpent)}</p>
      {d.ideal !== null && <p className="num flex justify-between gap-4"><span className="text-muted">{t("budget.timeline.pace")}</span> {money(d.ideal)}</p>}
    </div>
  );
}

/**
 * The trip's money over its dates: what is committed by each day (dashed), what is spent (solid) and the
 * budget (flat). During the trip, a "today" marker and the even pace (budget spread across the days).
 */
export function BudgetTimeline({ data, currency, budget, today, showPace, height = 300 }: { data: TimelineDatum[]; currency: string; budget?: number; today?: string | null; showPace?: boolean; height?: number }) {
  const reduce = useReducedMotion();
  if (!data.length) return <div className="grid place-items-center text-sm text-muted" style={{ height }}>{tr("budget.charts.needDates")}</div>;
  const todayPoint = today ? data.find((d) => d.date === today) : null;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spentFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--visited)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--visited)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width="auto" tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })} domain={[0, (max: number) => Math.max(max, budget ?? 0) * 1.05]} />
          <Tooltip content={<TimelineTooltip currency={currency} />} />
          <Legend iconType="plainline" iconSize={14} wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
          {budget ? <ReferenceLine y={budget} stroke="var(--ink)" strokeOpacity={0.5} strokeDasharray="2 3" label={{ value: "Budget", position: "insideTopRight", fill: "var(--muted)", fontSize: 11 }} /> : null}
          {todayPoint ? <ReferenceLine x={todayPoint.label} stroke="var(--accent)" label={{ value: "Today", position: "insideTopLeft", fill: "var(--accent)", fontSize: 11 }} /> : null}
          <Line type="monotone" dataKey="cumPlanned" name="Committed (planned + spent)" stroke="var(--planned)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={!reduce} />
          <Area type="monotone" dataKey="cumSpent" name="Spent" stroke="var(--visited)" strokeWidth={2.5} fill="url(#spentFill)" isAnimationActive={!reduce} />
          {showPace && <Line type="linear" dataKey="ideal" name="Even pace" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="1 4" dot={false} connectNulls isAnimationActive={!reduce} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Small ring for "Budget used". The track stays visible at 0%. */
export function Ring({ value, size = 56, stroke = 6, color = "var(--visited)", track = "color-mix(in srgb, var(--muted) 28%, transparent)" }: { value: number; size?: number; stroke?: number; color?: string; track?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={value > 1 ? "var(--danger)" : color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} className="transition-[stroke-dashoffset] duration-1000 ease-out" />}
    </svg>
  );
}
