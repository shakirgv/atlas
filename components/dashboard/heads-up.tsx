"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { AlertTriangle, ArrowRight, BellRing, Check, Info } from "lucide-react";
import { toast } from "sonner";
import { setCountdownTask } from "@/actions/trips";
import type { Alert } from "@/lib/alerts";
import { climateKey, monthsInStay } from "@/lib/climate";
import { countdownItems, type CountdownItem } from "@/lib/countdown-tasks";
import { bySeverity } from "@/lib/trip-checks";
import { cn } from "@/lib/utils";
import { useClimate, useForecast } from "@/hooks/use-climate";
import { Panel } from "./panel";
import type { WeatherStop } from "./weather-tile";
import { fmtTemp } from "@/lib/format";

export type Countdown = { tripId: string; departure: string; today: string; done: string[] };

const ACTIONS: Record<Alert["kind"], string> = {
  get passport() { return tr("dashboard.headsUp.documents"); },
  get document() { return tr("dashboard.headsUp.documents"); },
  get dates() { return tr("dashboard.headsUp.addDates"); },
  get budget() { return tr("common.budget"); },
  get entry() { return tr("dashboard.headsUp.entryRules"); },
  get jetlag() { return tr("common.itinerary"); },
  get booking() { return tr("common.bookings"); },
  get packing() { return tr("common.packing"); },
  get insurance() { return tr("dashboard.headsUp.documents"); },
  get weather() { return tr("common.packing"); },
  get places() { return tr("common.places"); },
  get events() { return tr("events.title"); },
};

/** An info item when the arrival day (forecast) or the arrival month (typical) goes below freezing. */
function useColdAlert(stop: WeatherStop | null): { alert: Alert | null; loading: boolean } {
  const points = useMemo(() => (stop ? [stop] : []), [stop]);
  const climate = useClimate(points);
  const forecast = useForecast(stop?.lat ?? 0, stop?.lng ?? 0, Boolean(stop?.forecastDue));
  if (!stop) return { alert: null, loading: false };
  const day = forecast.days?.find((d) => d.date === stop.focusDate);
  const months = climate.data[climateKey(stop.lat, stop.lng)];
  const month = months?.find((m) => m.month === monthsInStay(stop.arrive, stop.depart)[0]);
  const low = day?.tmin ?? month?.tmin;
  const alert: Alert | null =
    low !== undefined && low < 0
      ? { id: "cold", level: "info", kind: "weather", title: tr("dashboard.headsUp.freezing2", { name: stop.name, fmtTemp: fmtTemp(low) }), detail: day ? tr("dashboard.headsUp.forecastLow") : tr("dashboard.headsUp.typicalLow"), href: "/packing" }
      : null;
  return { alert, loading: climate.loading || forecast.loading };
}

function AlertRow({ a }: { a: Alert }) {
  return (
    <li>
      <Link href={a.href} {...(/^https?:/.test(a.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cn("flex items-start gap-3 rounded-xl p-2.5 transition-colors", a.level === "danger" ? "bg-danger-soft hover:bg-danger/15" : a.level === "warning" ? "bg-planned-soft hover:bg-planned/25" : "bg-surface-2 hover:bg-ink/5")}>
        {a.level === "info" ? <Info className="mt-0.5 size-4 shrink-0 text-wishlist" /> : <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", a.level === "danger" ? "text-danger" : "text-[#b57a14] dark:text-planned")} />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{a.title}</span>
          <span className="block text-xs text-muted">{a.detail}</span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
            {a.action ?? ACTIONS[a.kind]} <ArrowRight className="size-3" />
          </span>
        </span>
      </Link>
    </li>
  );
}

const dueLabel = (t: CountdownItem) => (t.state === "overdue" ? "overdue" : t.state === "today" ? tr("dashboard.headsUp.dueToday") : tr("places.duplicates.inCity", { city: tr("units.days", { count: t.inDays }) }));

function Tasks({ countdown }: { countdown: Countdown }) {
  const tx = useTranslations();
  const [done, toggle] = useOptimistic(countdown.done, (state, change: { id: string; done: boolean }) => (change.done ? [...state, change.id] : state.filter((id) => id !== change.id)));
  const [, start] = useTransition();
  const [showDone, setShowDone] = useState(false);
  const items = countdownItems(countdown.departure, countdown.today, done);
  if (!items.length) return null;
  const open = items.filter((t) => !t.done);
  const finished = items.filter((t) => t.done);

  const set = (id: string, next: boolean) =>
    start(async () => {
      toggle({ id, done: next });
      const res = await setCountdownTask(countdown.tripId, id, next);
      if (!res.ok) toast.error(res.error);
    });

  const row = (t: CountdownItem) => (
    <li key={t.id} className="flex items-center gap-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={t.done}
        aria-label={t.label}
        onClick={() => set(t.id, !t.done)}
        className={cn("grid size-5 shrink-0 place-items-center rounded-md border transition-colors", t.done ? "border-visited bg-visited text-white" : "border-muted/60 hover:border-accent")}
      >
        {t.done && <Check className="size-3.5" />}
      </button>
      <span className={cn("min-w-0 flex-1 text-sm", t.done && "text-muted line-through")}>
        {t.href && !t.done ? (
          <Link href={t.href} className="hover:text-accent">
            {t.label}
          </Link>
        ) : (
          t.label
        )}
      </span>
      {!t.done && <span className={cn("shrink-0 text-xs", t.state === "overdue" ? "font-medium text-danger" : "text-muted")}>{dueLabel(t)}</span>}
    </li>
  );

  return (
    <div className="mt-4 border-t border-border pt-3">
      <h3 className="eyebrow !font-sans mb-2">{tx("dashboard.headsUp.beforeYouGo")}</h3>
      <ul className="flex flex-col gap-2">
        {open.map(row)}
        {showDone && finished.map(row)}
      </ul>
      {!open.length && <p className="text-sm text-muted">{tx("dashboard.headsUp.nothingLeft")}</p>}
      {finished.length > 0 && (
        <button type="button" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone} className="mt-2 text-xs font-medium text-accent">
          {showDone ? tx("dashboard.headsUp.hideDone") : tx("dashboard.headsUp.doneCount", { count: finished.length })}
        </button>
      )}
    </div>
  );
}

const SHOWN = 5;

export function HeadsUp({ alerts, weather, countdown }: { alerts: Alert[]; weather: WeatherStop | null; countdown: Countdown | null }) {
  const t = useTranslations();
  const cold = useColdAlert(weather);
  const [expanded, setExpanded] = useState(false);
  const all = bySeverity(cold.alert ? [...alerts, cold.alert] : alerts);
  const shown = expanded ? all : all.slice(0, SHOWN);
  return (
    <Panel title={t("dashboard.headsUp.title")} icon={BellRing} className="h-full">
      {all.length ? (
        <>
          <ul className="flex flex-col gap-2">
            {shown.map((a) => (
              <AlertRow key={a.id} a={a} />
            ))}
          </ul>
          {all.length > SHOWN && (
            <button type="button" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} className="mt-2 self-start text-xs font-medium text-accent">
              {expanded ? t("common.showFewer") : t("common.showMoreCount", { count: all.length - SHOWN })}
            </button>
          )}
        </>
      ) : cold.loading ? (
        <p className="text-sm text-muted">{t("dashboard.headsUp.checking")}</p>
      ) : (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted">
          <span className="grid size-10 place-items-center rounded-full bg-visited-soft text-visited">
            <Check className="size-5" />
          </span>
          {t("dashboard.headsUp.allClear")}
        </div>
      )}
      {countdown && <Tasks countdown={countdown} />}
    </Panel>
  );
}
