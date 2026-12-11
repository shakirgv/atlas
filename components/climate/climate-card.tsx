"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CloudOff, CloudSun, Droplets, Star, Wind, ChevronRight } from "lucide-react";
import { climateKey, weatherFromCode, type ForecastDay, isBestMonth, monthsInStay, placeChartLabels, verdictForStay, verdictReason, type ChartLabelCandidate, type ClimateMonth } from "@/lib/climate";
import { useClimate, useForecast } from "@/hooks/use-climate";
import { forecastForStay, forecastOn } from "@/lib/city-page";
import { fmtDate, todayIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Segmented, Skeleton } from "@/components/ui/misc";
import { VerdictChip } from "./verdict-chip";
import { fmtList, fmtTemp, monthNames } from "@/lib/format";

const pct = (v: number, lo: number, hi: number) => ((v - lo) / (hi - lo)) * 100;
/** Height of the temperature plot in px (the `h-36` below). The label layout works in pixels. */
const TEMP_PLOT_H = 144;

/** Width of an element, kept up to date as the card is resized. 0 until measured. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.getBoundingClientRect().width);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Twelve months as two small panels on a shared month axis: temperature range above, rain below. */
export function ClimateChart({ months, planned }: { months: ClimateMonth[]; planned: number[] }) {
  const t = useTranslations();
  const [active, setActive] = useState<number | null>(null);
  const lo = Math.floor(Math.min(...months.map((m) => m.tmin)) / 5) * 5;
  const hi = Math.ceil(Math.max(...months.map((m) => m.tmax)) / 5) * 5;
  const span = hi - lo || 5;
  const top = lo + span;
  const step = span <= 15 ? 5 : span <= 30 ? 10 : 20;
  const ticks = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => lo + i * step);
  const maxRain = Math.max(1, ...months.map((m) => m.precip));
  const hottest = months.reduce((a, b) => (b.tmax > a.tmax ? b : a)).month;
  const coldest = months.reduce((a, b) => (b.tmin < a.tmin ? b : a)).month;
  const hasPlan = planned.length > 0;
  const on = active != null ? months.find((m) => m.month === active) : null;
  const [plotRef, plotWidth] = useWidth();

  // Each month's high goes above its bar and its low below it. Months of the stay come first, then the
  // hottest and the coldest; a label that would cover another one is left to the hover tooltip.
  const colW = plotWidth / 12;
  const wanted: ChartLabelCandidate[] = [];
  const addLabels = (m: ClimateMonth, high: boolean, low: boolean) => {
    const x = (m.month - 0.5) * colW;
    if (high) wanted.push({ key: `max-${m.month}`, text: String(Math.round(m.tmax)), x, y: TEMP_PLOT_H * (1 - pct(m.tmax, lo, top) / 100) - 8 });
    if (low) wanted.push({ key: `min-${m.month}`, text: String(Math.round(m.tmin)), x, y: TEMP_PLOT_H * (1 - pct(m.tmin, lo, top) / 100) + 8 });
  };
  for (const m of months) if (planned.includes(m.month)) addLabels(m, true, true);
  for (const m of months) if (m.month === hottest) addLabels(m, true, false);
  for (const m of months) if (m.month === coldest) addLabels(m, false, true);
  const shown = new Set(plotWidth ? placeChartLabels(wanted).map((l) => l.key) : []);

  const column = (m: ClimateMonth, children: React.ReactNode) => (
    <button
      key={m.month}
      type="button"
      className="relative h-full min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
      aria-label={verdictReason(m)}
      onMouseEnter={() => setActive(m.month)}
      onFocus={() => setActive(m.month)}
      onClick={() => setActive(m.month)}
    >
      {planned.includes(m.month) && <span className="absolute inset-0 rounded-md bg-accent-soft" />}
      {active === m.month && <span className="absolute inset-0 rounded-md bg-ink/5 dark:bg-white/5" />}
      {children}
    </button>
  );

  return (
    <div onMouseLeave={() => setActive(null)} className="relative">
      <p className="text-xs text-muted">{t("climate.tempRange")}</p>
      <div className="relative mt-5 h-36 pl-9">
        {ticks.map((tick) => (
          <div key={tick} className="absolute inset-x-0 flex items-center" style={{ bottom: `${pct(tick, lo, top)}%` }}>
            <span className="num w-9 -translate-y-1/2 pr-1.5 text-right text-[10px] leading-none text-muted">{Math.round(tick)}</span>
            <span className="-translate-y-1/2 h-px flex-1 bg-border" />
          </div>
        ))}
        <div ref={plotRef} className="absolute inset-y-0 left-9 right-0 grid grid-cols-12">
          {months.map((m) =>
            column(
              m,
              <>
                <span
                  className={cn("absolute left-1/2 w-2 -translate-x-1/2 rounded-[4px] bg-accent sm:w-2.5", hasPlan && !planned.includes(m.month) && "opacity-40")}
                  style={{ bottom: `${pct(m.tmin, lo, top)}%`, top: `${100 - pct(m.tmax, lo, top)}%` }}
                />
                {shown.has(`max-${m.month}`) && (
                  <span className="num absolute inset-x-0 text-center text-[10px] font-medium leading-none" style={{ bottom: `calc(${pct(m.tmax, lo, top)}% + 3px)` }}>
                    {Math.round(m.tmax)}
                  </span>
                )}
                {shown.has(`min-${m.month}`) && (
                  <span className="num absolute inset-x-0 text-center text-[10px] font-medium leading-none" style={{ top: `calc(${100 - pct(m.tmin, lo, top)}% + 3px)` }}>
                    {Math.round(m.tmin)}
                  </span>
                )}
              </>,
            ),
          )}
        </div>
      </div>

      <p className="mb-1.5 mt-3 text-xs text-muted">{t("climate.rainPerMonth")}</p>
      <div className="relative h-12 pl-9">
        <span className="num absolute left-0 top-0 w-9 pr-1.5 text-right text-[10px] leading-none text-muted">{tr("climate.rainAxisMax", { max: Math.round(maxRain) })}</span>
        <span className="num absolute bottom-0 left-0 w-9 pr-1.5 text-right text-[10px] leading-none text-muted">{t("climate.rainAxisZero")}</span>
        <span className="absolute inset-x-0 bottom-0 ml-9 h-px bg-border" />
        <div className="absolute inset-y-0 left-9 right-0 grid grid-cols-12">
          {months.map((m) =>
            column(
              m,
              <span
                className={cn("absolute bottom-0 left-1/2 w-2 -translate-x-1/2 rounded-t-[4px] bg-wishlist sm:w-2.5", hasPlan && !planned.includes(m.month) && "opacity-40")}
                style={{ height: `${Math.max(pct(m.precip, 0, maxRain), m.precip > 0 ? 3 : 0)}%` }}
              />,
            ),
          )}
        </div>
      </div>

      <div className="mt-1 grid grid-cols-12 pl-9" aria-hidden>
        {months.map((m) => (
          <span key={m.month} className={cn("flex flex-col items-center text-[11px] leading-tight", planned.includes(m.month) ? "font-semibold text-ink" : "text-muted")}>
            {monthNames("short")[m.month - 1]![0]}
            {isBestMonth(m) && <Star className="mt-0.5 size-2.5 fill-visited text-visited" />}
          </span>
        ))}
      </div>

      {on && (
        <div
          className="pointer-events-none absolute top-5 z-10 w-44 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-bg shadow-lg"
          style={{ left: `clamp(0px, calc(${((on.month - 0.5) / 12) * 100}% - 88px + 14px), calc(100% - 176px))` }}
        >
          <p className="font-semibold">{monthNames()[on.month - 1]}</p>
          <p className="num">
            {tr("climate.range", { min: fmtTemp(on.tmin, { unit: false }), max: fmtTemp(on.tmax) })}
          </p>
          <p className="num">
            {tr("climate.rainDays", { rain: Math.round(on.precip), wetDays: Math.round(on.wetDays) })}
          </p>
        </div>
      )}
    </div>
  );
}

/** City "Climate" card. Presentational: the data comes in, so every state can be previewed. */
export function ClimateCard({ months, loading, arrive, depart, className, extra }: { months: ClimateMonth[] | null | undefined; loading?: boolean; arrive?: string | null; depart?: string | null; className?: string; /** Beside the title, e.g. a switch to the forecast. */ extra?: React.ReactNode }) {
  const t = useTranslations();
  const planned = monthsInStay(arrive, depart);
  const verdict = months ? verdictForStay(months, arrive, depart) : null;
  const best = months?.filter(isBestMonth) ?? [];
  return (
    <section className={cn("card p-5", className)} aria-label={t("climate.title")}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <CloudSun className="size-5 text-accent" /> {t("climate.title")}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{tr("climate.typical")}</p>
        </div>
        {extra ?? (verdict && <VerdictChip verdict={verdict.verdict} title={verdictReason(verdict.month)} />)}
      </div>
      {months ? (
        <>
          <ClimateChart months={months} planned={planned} />
          <div className="mt-3 flex flex-col gap-1 text-xs text-muted">
            {planned.length > 0 && (
              <p className="flex items-center gap-1.5">
                <span aria-hidden className="h-4 w-3 shrink-0 rounded-[3px] bg-accent-soft" /> {tr("climate.yourDates", { months: fmtList(planned.map((m) => monthNames("short")[m - 1]!), "unit", "narrow") })}
              </p>
            )}
            {best.length > 0 && (
              <p className="flex items-center gap-1.5">
                <Star className="size-2.5 fill-visited text-visited" /> {tr("climate.bestMonths", { months: fmtList(best.map((m) => monthNames("short")[m.month - 1]!), "unit", "narrow") })}
              </p>
            )}
          </div>
          <details className="group mt-3 text-xs">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /> {t("climate.seeNumbers")}
            </summary>
            <table className="num mt-2 w-full text-right">
              <thead className="text-muted">
                <tr>
                  <th scope="col" className="py-0.5 text-left font-medium">{t("common.month")}</th>
                  <th scope="col" className="font-medium">{t("climate.low")}</th>
                  <th scope="col" className="font-medium">{t("climate.high")}</th>
                  <th scope="col" className="font-medium">{t("climate.rain")}</th>
                  <th scope="col" className="font-medium">{t("climate.wetDays")}</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month} className={cn("border-t border-border", planned.includes(m.month) && "font-semibold")}>
                    <th scope="row" className="py-0.5 text-left font-[inherit]">{monthNames("short")[m.month - 1]}</th>
                    <td>{m.tmin}</td>
                    <td>{m.tmax}</td>
                    <td>{Math.round(m.precip)}</td>
                    <td>{Math.round(m.wetDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : loading ? (
        <Skeleton className="h-52 w-full" />
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-6 text-sm text-muted">
          <CloudOff className="size-4 shrink-0" /> {t("climate.retryLater")}
        </p>
      )}
    </section>
  );
}

/** The stay's daily forecast: icon, low and high, chance of rain and wind. Presentational. */
export function ForecastList({ days, reachesTo }: { days: ForecastDay[]; reachesTo: string | null }) {
  const t = useTranslations();
  return (
    <div>
      <ul className="flex flex-col divide-y divide-border" aria-label={t("climate.climateCard.dailyForecast")}>
        {days.map((d) => {
          const w = weatherFromCode(d.code);
          return (
            <li key={d.date} className="grid grid-cols-[3.75rem_1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2 text-sm">
              <span className="num leading-tight">
                <span className="block font-medium">{fmtDate(d.date, "EEE")}</span>
                <span className="block text-xs text-muted">{fmtDate(d.date, "d MMM")}</span>
              </span>
              <w.icon className="size-5 text-accent" aria-label={w.label} />
              <span className="num text-xs text-muted">
                <span className="inline-flex items-center gap-1" title={t("climate.climateCard.chancePrecipitation")}>
                  <Droplets className="size-3" /> {d.rainChance != null ? `${Math.round(d.rainChance)}%` : "–"}
                </span>
                <span className="ml-3 inline-flex items-center gap-1" title={t("climate.climateCard.highestWind")}>
                  <Wind className="size-3" /> {d.wind != null ? `${Math.round(d.wind)} km/h` : "–"}
                </span>
              </span>
              <span className="num text-right font-medium">
                {Math.round(d.tmin)}° <span className="text-muted">/</span> {Math.round(d.tmax)}°
              </span>
            </li>
          );
        })}
      </ul>
      {reachesTo && <p className="mt-2 text-xs text-muted">{tr("climate.forecastReaches", { date: fmtDate(reachesTo, "d MMM") })}</p>}
    </div>
  );
}

/**
 * City climate card. Within 14 days of arriving, or during the stay, it opens on the daily forecast for the
 * stay (Open-Meteo, cached for three hours); "Typical climate" switches back to the monthly chart.
 */
export function CityClimateCard({ lat, lng, arrive, depart, className }: { lat: number; lng: number; arrive?: string | null; depart?: string | null; className?: string }) {
  const t = useTranslations();
  const today = todayIso();
  const live = forecastOn(arrive, depart, today);
  const [mode, setMode] = useState<"forecast" | "typical">("forecast");
  const showForecast = live && mode === "forecast";
  const { data, loading } = useClimate([{ lat, lng }]);
  const forecast = useForecast(lat, lng, showForecast);
  const switcher = <Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "forecast", label: t("climate.forecast") }, { value: "typical", label: t("climate.typicalClimate") }]} />;
  if (!showForecast) return <ClimateCard months={data[climateKey(lat, lng)]} loading={loading} arrive={arrive} depart={depart} className={className} extra={live ? switcher : undefined} />;

  const inStay = forecast.days ? forecastForStay(forecast.days, arrive, depart) : [];
  const last = forecast.days?.at(-1)?.date ?? null;
  const reaches = last && (depart ?? arrive) && last < (depart ?? arrive!) ? last : null;
  return (
    <section className={cn("card p-5", className)} aria-label={t("climate.forecast")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <CloudSun className="size-5 text-accent" /> {t("climate.forecast")}
        </h2>
        {switcher}
      </div>
      {forecast.loading ? (
        <Skeleton className="h-52 w-full" />
      ) : inStay.length ? (
        <ForecastList days={inStay} reachesTo={reaches} />
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-6 text-sm text-muted">
          <CloudOff className="size-4 shrink-0" /> {forecast.failed ? t("climate.climateCard.forecastUnavailableWillTryAgain") : t("climate.climateCard.forecastDoesNotReachThese")}
        </p>
      )}
    </section>
  );
}
