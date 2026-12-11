"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import { AlertTriangle, ArrowDown, ArrowUpDown, CalendarClock, Clock, Footprints, Loader2, Pencil, Sunrise, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { updateStop } from "@/actions/itinerary";
import { distanceLabel, modeMinutes, OVERRIDE_MODES, type BarBlock, type Connector, type Issue, type IssueFix, type OverrideMode } from "@/lib/day-schedule";
import { durationLabel, fromMinutes } from "@/lib/day-plan";
import { formatHours } from "@/lib/place-visit";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { Input, NativeSelect } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** "↓ 8 min walk · 650 m" between two stops. A stop that can be edited lets the way be set by hand. */
export function ConnectorLine({ connector, stopId, onLocal }: { connector: Connector; stopId: string | null; onLocal?: (patch: { travel_mode: string | null; travel_minutes: number | null }) => void }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<OverrideMode>(connector.manual ? (connector.mode as OverrideMode) : connector.mode === "pedestrian" ? "walk" : "taxi");
  const [minutes, setMinutes] = useState(String(connector.minutes));
  const [pending, start] = useTransition();
  const [working, setWorking] = useState(false);

  // A new way of getting there fills in its own time: walking and taxi from the routing service, metro and bus from the distance.
  const pickMode = async (next: OverrideMode) => {
    setMode(next);
    const leg = connector.leg;
    if (!leg) return;
    const estimate = modeMinutes(next, leg.km);
    setMinutes(String(estimate));
    if (next !== "walk" && next !== "taxi") return;
    setWorking(true);
    try {
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ legs: [{ from: [leg.from.lat, leg.from.lng], to: [leg.to.lat, leg.to.lng], mode: next === "walk" ? "pedestrian" : "car" }] }),
      });
      const json = res.ok ? ((await res.json()) as { results?: ({ minutes: number } | null)[] }) : null;
      const routed = json?.results?.[0]?.minutes;
      if (routed) setMinutes((cur) => (cur === String(estimate) ? String(modeMinutes(next, leg.km, next === "walk" ? { walk: routed } : { car: routed })) : cur));
    } catch {
      // The distance estimate stays.
    } finally {
      setWorking(false);
    }
  };
  const text = `${connector.minutes} min ${connector.label}${connector.meters ? ` · ${distanceLabel(connector.meters)}` : ""}`;

  const save = (patch: { travel_mode: OverrideMode | null; travel_minutes: number | null }) =>
    start(async () => {
      if (!stopId) return;
      const res = await updateStop(stopId, {}, patch);
      if (!res.ok) return void toast.error(res.error);
      if (res.data.needsMigration) return void toast.warning(res.data.needsMigration);
      onLocal?.(patch);
      setOpen(false);
    });

  const line = (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <ArrowDown className="size-3" />
      {connector.routed || connector.manual ? "" : "≈ "}
      {text}
      {connector.manual && <span className="rounded-full bg-ink/5 px-1 text-[10px]">{tr("itinerary.connector.set")}</span>}
    </span>
  );

  return (
    <div className="flex items-center gap-1 py-0.5 pl-[3.25rem] text-[11px] text-muted" data-testid="connector">
      {stopId ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" className="group/c inline-flex items-center gap-1 rounded-md px-1 hover:bg-ink/5 hover:text-ink" title={t("itinerary.connector.changeHint")}>
              {line}
              <Pencil className="size-2.5 opacity-0 group-hover/c:opacity-100" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-3" onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 text-xs text-muted">{t("itinerary.connector.explain")}</p>
            <div className="flex gap-2">
              <NativeSelect value={mode} onChange={(e) => void pickMode(e.target.value as OverrideMode)} aria-label={t("itinerary.connector.way")} className="flex-1">
                {OVERRIDE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m === "walk" ? t("itinerary.itemKinds.walk") : m === "metro" ? t("itinerary.connector.modeMetro") : m === "taxi" ? t("itinerary.connector.modeTaxi") : t("itinerary.itemKinds.bus")}
                  </option>
                ))}
              </NativeSelect>
              <Input value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" aria-label={t("itinerary.connector.minutes")} className="w-20 tabular-nums" />
            </div>
            <p className="mt-1 h-4 text-[11px] text-muted" aria-live="polite">
              {working ? t("itinerary.connector.working") : mode === "metro" || mode === "bus" ? t("itinerary.connector.transitEstimate") : ""}
            </p>
            <div className="mt-2 flex justify-between gap-2">
              <Button size="sm" variant="ghost" disabled={pending || !connector.manual} onClick={() => save({ travel_mode: null, travel_minutes: null })}>
                {t("itinerary.connector.useEstimate")}
              </Button>
              <Button
                size="sm"
                disabled={pending || working}
                onClick={() => {
                  const n = Number(minutes);
                  if (!Number.isInteger(n) || n < 0 || n > 1440) return void toast.error(t("itinerary.connector.minutesInvalid"));
                  save({ travel_mode: mode, travel_minutes: n });
                }}
              >
                {pending && <Loader2 className="animate-spin" />} {t("common.save")}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <span className="px-1">{line}</span>
      )}
    </div>
  );
}

/** Warnings under a stop, each with its fix. */
export function IssueList({ issues, onFix }: { issues: Issue[]; onFix: (issue: Issue, fix: IssueFix) => void }) {
  const t = useTranslations();
  return (
    <ul className="mt-1.5 ml-8 flex flex-col gap-1" data-testid="stop-issues">
      {issues.map((i, n) => (
        <li key={n} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-danger-soft px-2 py-1 text-xs" role="status">
          <AlertTriangle className="size-3.5 shrink-0 text-danger" />
          <span>{i.text}</span>
          {i.fixes.map((f, k) =>
            f.kind === "hint" ? (
              <span key={k} className="text-muted">
                {f.text}
              </span>
            ) : (
              <button key={k} type="button" onClick={() => onFix(i, f)} className="font-medium text-accent hover:underline">
                {f.kind === "move" ? t("itinerary.issues.moveTo", { time: f.time }) : t("itinerary.issues.swap")}
              </button>
            ),
          )}
        </li>
      ))}
    </ul>
  );
}

/** "2 issues" on the day's header. */
export function IssuesChip({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-danger", className)} data-testid="issues-chip">
      <AlertTriangle className="size-3" /> {tr("units.issues", { count: count })}
    </span>
  );
}

export function OverloadNote({ minutes }: { minutes: number }) {
  return (
    <p className="mt-3 flex items-center gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm text-ink" role="status" data-testid="long-day">
      <Clock className="size-4 shrink-0 text-[#b57a14] dark:text-planned" />
      {tr("itinerary.issues.overloaded", { hours: formatHours(minutes) })}
    </p>
  );
}

/** The day at a glance: stops as coloured blocks and travel as hatched gaps, 07:00 to midnight. */
export function DayBar({ bar }: { bar: { start: number; end: number; blocks: BarBlock[] } }) {
  if (!bar.blocks.length) return null;
  const span = bar.end - bar.start;
  const pct = (m: number) => `${((Math.max(bar.start, Math.min(bar.end, m)) - bar.start) / span) * 100}%`;
  const width = (b: BarBlock) => `${(Math.max(0, Math.min(bar.end, b.to) - Math.max(bar.start, b.from)) / span) * 100}%`;
  const ticks: number[] = [];
  for (let h = Math.ceil(bar.start / 60); h * 60 <= bar.end; h += 3) ticks.push(h * 60);
  return (
    <div className="mt-3" aria-hidden data-testid="day-bar">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border">
        {bar.blocks.map((b) => (
          <span
            key={b.key}
            title={b.title}
            className="absolute inset-y-0"
            style={{
              left: pct(b.from),
              width: width(b),
              background: b.kind === "stop" ? b.color : "repeating-linear-gradient(135deg, var(--muted) 0 2px, transparent 2px 5px)",
              opacity: b.kind === "stop" ? 0.9 : 0.55,
            }}
          />
        ))}
      </div>
      <div className="relative mt-0.5 h-3 text-[9px] tabular-nums text-muted">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: pct(t) }}>
            {fromMinutes(t === 1440 ? 1439 : t).slice(0, 2)}
          </span>
        ))}
      </div>
    </div>
  );
}

export type OptimizePreview = {
  before: { key: string; title: string; number: number }[];
  after: { key: string; title: string; time: string | null }[];
  beforeMinutes: number;
  afterMinutes: number;
  changed: boolean;
};

/** Before and after of "Optimize order"; nothing changes until Apply. */
export function OptimizeDialog({ preview, onClose, onApply, pending }: { preview: OptimizePreview | null; onClose: () => void; onApply: () => void; pending: boolean }) {
  const t = useTranslations();
  const saved = preview ? preview.beforeMinutes - preview.afterMinutes : 0;
  return (
    <Dialog open={Boolean(preview)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowUpDown className="size-5 text-accent" /> {t("itinerary.optimize.menu")}
          </DialogTitle>
          <DialogDescription>
            {preview && !preview.changed
              ? t("itinerary.optimize.alreadyBest")
              : t("itinerary.optimize.saves", { duration: durationLabel(Math.max(saved, 0)), before: preview?.beforeMinutes ?? 0, after: preview?.afterMinutes ?? 0 })}
          </DialogDescription>
        </DialogHeader>
        {preview && (
          <DialogBody className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="eyebrow mb-1.5">{t("itinerary.optimize.now")}</p>
              <ol className="flex flex-col gap-1">
                {preview.before.map((b) => (
                  <li key={b.key} className="flex gap-2">
                    <span className="w-4 shrink-0 text-right tabular-nums text-muted">{b.number}</span>
                    <span className="min-w-0">{b.title}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <p className="eyebrow mb-1.5">{t("itinerary.optimize.newOrder")}</p>
              <ol className="flex flex-col gap-1">
                {preview.after.map((a, i) => (
                  <li key={a.key} className="flex gap-2">
                    <span className="w-4 shrink-0 text-right tabular-nums text-muted">{i + 1}</span>
                    <span className="min-w-0">
                      {a.time && <span className="mr-1 tabular-nums text-muted">{a.time}</span>}
                      {a.title}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </DialogBody>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={onApply} disabled={pending || !preview?.changed}>
            {pending ? <Loader2 className="animate-spin" /> : <CalendarClock />} {t("itinerary.optimize.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type DayInfoData = {
  weather: { icon: LucideIcon; label: string; tmax: number; tmin: number; typical: boolean } | null;
  sun: string | null;
  cost: { text: string; detail: string } | null;
  walk: string | null;
};

/**
 * Weather, daylight, the estimated cost and the walking of a day. In full under an open day; as icons with
 * tooltips in a compact row.
 */
export function DayInfo({ info, iconsOnly = false, className }: { info: DayInfoData; iconsOnly?: boolean; className?: string }) {
  const t = useTranslations();
  const temp = (n: number) => `${Math.round(n)}°`;
  const items: { key: string; icon: LucideIcon; text: string; tip: string }[] = [];
  if (info.weather) {
    const range = `${temp(info.weather.tmin)}…${temp(info.weather.tmax)}`;
    items.push({ key: "weather", icon: info.weather.icon, text: info.weather.typical ? t("itinerary.dayInfo.typical", { range }) : range, tip: info.weather.typical ? t("itinerary.dayInfo.typicalTip", { range }) : `${info.weather.label}, ${range}` });
  }
  if (info.sun) items.push({ key: "sun", icon: Sunrise, text: info.sun, tip: t("itinerary.dayInfo.sunTip", { times: info.sun }) });
  if (info.cost) items.push({ key: "cost", icon: Wallet, text: info.cost.text, tip: info.cost.detail });
  if (info.walk) items.push({ key: "walk", icon: Footprints, text: info.walk, tip: t("itinerary.dayInfo.walkTip", { distance: info.walk }) });
  if (!items.length) return null;
  if (iconsOnly)
    return (
      <span className={cn("flex shrink-0 items-center gap-1.5 text-muted", className)} data-testid="day-info">
        {items.map((i) => (
          <Tooltip key={i.key} content={i.tip}>
            <span tabIndex={0} aria-label={i.tip} className="grid size-5 place-items-center rounded outline-none focus-visible:ring-2 focus-visible:ring-accent">
              <i.icon className="size-3.5" aria-hidden />
            </span>
          </Tooltip>
        ))}
      </span>
    );
  return (
    <ul className={cn("mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted", className)} data-testid="day-info" aria-label={t("itinerary.dayInfo.label")}>
      {items.map((i) => (
        <li key={i.key} className="inline-flex items-center gap-1.5 tabular-nums" title={i.tip}>
          <i.icon className="size-3.5 shrink-0" aria-hidden />
          {i.text}
        </li>
      ))}
    </ul>
  );
}
