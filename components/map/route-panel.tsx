"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, Earth, House, Plus, Search, X } from "lucide-react";
import { fmtDate, fmtRange, fmtRangeCompact } from "@/lib/dates";
import { mapStatusOf, type MapCountryState } from "@/lib/map-status";
import type { MapTrip, MapTripCountry, MapScope } from "@/lib/map-trips";
import { searchRoute } from "@/lib/map-view";
import { transportMeta } from "@/lib/transport";
import { stayText, tripTotals, type TripLeg } from "@/lib/trip-legs";
import { cn } from "@/lib/utils";

import { GeoStatusChip } from "@/components/common/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDistance } from "@/lib/format";

const nf = new Intl.NumberFormat("en-GB");
const fmtKm = (km: number) => fmtDistance(km, { digits: 0 });
function fmtHours(h: number) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return hh ? `${hh} h${mm ? ` ${mm} min` : ""}` : tr("units.durationMinutes", { minutes: mm });
}
const fmtCo2 = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(kg >= 10_000 ? 0 : 1)} t` : tr("packing.bags.weight", { kg: nf.format(kg) }));

/** Distance, estimated flight time and CO₂, cities and nights, for the trips in view. */
export function TripTotalsBlock({ legs, className }: { legs: TripLeg[]; className?: string }) {
  const tx = useTranslations();
  const t = useMemo(() => tripTotals(legs), [legs]);
  if (!legs.length) return null;
  const items = [
    { label: tx("map.routePanel.distance"), value: fmtKm(t.km), title: tx("map.routePanel.distanceHint") },
    { label: tx("map.routePanel.flightTime"), value: t.flights ? fmtHours(t.flightHours) : "—", est: true, title: tx("map.routePanel.flightTimeHint") },
    { label: tx("map.routePanel.co2"), value: fmtCo2(t.co2Kg), est: true, title: tx("map.routePanel.co2Hint") },
    { label: tx("common.cities"), value: String(t.cities) },
    { label: tx("map.routePanel.nights"), value: String(t.nights) },
  ];
  return (
    <dl className={cn("grid grid-cols-3 gap-x-3 gap-y-2 rounded-2xl border border-border bg-surface-2 px-3 py-2.5", className)} data-testid="trip-totals">
      {items.map((i) => (
        <div key={i.label} className="min-w-0" title={i.title}>
          <dt className="text-[11px] leading-4 text-muted">
            {i.label}
            {i.est && <span className="ml-1 rounded bg-ink/[0.06] px-1 text-[10px] dark:bg-white/[0.08]">{tx("map.routePanel.estimateShort")}</span>}
          </dt>
          <dd className="num truncate font-display text-[15px] font-semibold leading-5">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function LegBadge({ leg }: { leg: TripLeg }) {
  const t = useTranslations();
  if (leg.booking === "booked")
    return <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-visited-soft px-1.5 text-[10px] font-semibold text-visited">{t("enums.bookingStatus.booked")}</span>;
  if (leg.booking === "pending")
    return <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-planned-soft px-1.5 text-[10px] font-semibold text-ink">{t("enums.bookingStatus.pending")}</span>;
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-danger-soft px-1.5 text-[10px] font-semibold text-danger">
      <AlertTriangle className="size-3" aria-hidden />
      {leg.isReturn ? t("map.routePanel.returnNotBooked") : t("enums.bookingStatus.notBooked")}
    </span>
  );
}

function LegRow({ leg, onHover }: { leg: TripLeg; onHover: (key: string | null) => void }) {
  const t = useTranslations();
  const meta = transportMeta(leg.mode);
  const stay = leg.to.home ? "" : stayText(leg.to);
  const when = [leg.date ? fmtDate(leg.date, "d MMM") : null, leg.time].filter(Boolean).join(" ");
  return (
    <li
      className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink/[0.04] dark:hover:bg-white/[0.04]"
      onMouseEnter={() => onHover(leg.key)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(leg.key)}
      onBlur={() => onHover(null)}
      tabIndex={0}
      data-testid="route-leg"
    >
      <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", leg.mode ? "bg-accent-soft text-accent" : "border border-dashed border-border text-muted")} title={leg.mode ? meta.label : t("transport.notSet")}>
        {leg.to.home ? <House className="size-3.5" /> : <meta.icon className="size-3.5" />}
        <span className="sr-only">{leg.mode ? meta.label : t("transport.notSet")}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start justify-between gap-2">
          <span className="text-[13px] font-medium leading-5 [overflow-wrap:anywhere]">
            {leg.from.name} → {leg.to.name}
          </span>
          <LegBadge leg={leg} />
        </span>
        {stay && <span className="text-xs text-muted">{stay}</span>}
        <span className="num text-[11px] text-muted">
          {[when && (leg.booking ? tr("map.routePanel.departs", { when }) : when), leg.km != null ? fmtKm(leg.km) : null].filter(Boolean).join(" · ")}
        </span>
      </span>
    </li>
  );
}

type Row = { trip: MapTrip; country: MapTripCountry; n: number; legs: TripLeg[] };

function CountryRow({ row, states, open, onToggle, onHoverCountry, onHoverLeg }: { row: Row; states: Record<string, MapCountryState>; open: boolean; onToggle: () => void; onHoverCountry: (code: string | null) => void; onHoverLeg: (key: string | null) => void }) {
  const t = useTranslations();
  const { country: c, trip } = row;
  const m = transportMeta(c.transport);
  const status = mapStatusOf(c.status, trip.dream);
  const ongoing = states[c.code]?.display === "ongoing" && status !== "visited" && status !== "dream";
  return (
    <li>
      <div className="flex items-start gap-1 rounded-xl hover:bg-ink/[0.04] dark:hover:bg-white/[0.04]" onMouseEnter={() => onHoverCountry(c.code)} onMouseLeave={() => onHoverCountry(null)}>
        <Link href={`/countries/${c.id}`} className="flex min-w-0 flex-1 items-start gap-3 px-2 py-2">
          <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-bg">{row.n}</span>
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft" title={c.transport ? m.label : t("transport.notSet")}>
            <m.icon className={cn("size-3.5", c.transport ? "text-accent" : "text-muted")} />
            <span className="sr-only">{c.transport ? m.label : t("transport.notSet")}</span>
          </span>
          <span className="text-xl leading-none">{c.flag}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-medium [overflow-wrap:anywhere]">{c.name}</span>
            <span className="text-xs text-muted">{fmtRange(c.arrive, c.depart)}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <GeoStatusChip status={ongoing ? "ongoing" : status} size="sm" />
              {tr("units.cities", { count: c.cities })}
            </span>
          </span>
        </Link>
        {row.legs.length > 0 && (
          <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? tr("map.routePanel.hideLegs", { country: c.name }) : tr("map.routePanel.showLegs", { country: c.name })} className="mr-1 mt-2 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink">
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {open && (
        <ol className="mb-1 ml-[46px] flex flex-col border-l border-border pl-1.5" aria-label={t("map.routePanel.legsIn", { country: c.name })}>
          {row.legs.map((l) => (
            <LegRow key={l.key} leg={l} onHover={onHoverLeg} />
          ))}
        </ol>
      )}
    </li>
  );
}

/** The Route side panel: totals, then countries in route order (grouped by trip in "All time"), each with its legs. */
export function RoutePanel({
  trips,
  scope,
  states,
  titled,
  onAdd,
  onHoverCountry,
  onHoverLeg,
}: {
  trips: MapTrip[];
  scope: MapScope;
  states: Record<string, MapCountryState>;
  titled: boolean;
  onAdd: () => void;
  onHoverCountry: (code: string | null) => void;
  onHoverLeg: (key: string | null) => void;
}) {
  const tx = useTranslations();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const groups = useMemo(
    () =>
      trips.map((trip) => {
        const legsByCountry = new Map<string, TripLeg[]>();
        for (const l of trip.legs) if (l.tripCountryId) legsByCountry.set(l.tripCountryId, [...(legsByCountry.get(l.tripCountryId) ?? []), l]);
        const rows: Row[] = searchRoute(trip.countries, query).map(({ country, n }) => ({ trip, country, n, legs: legsByCountry.get(country.id) ?? [] }));
        return { trip, rows };
      }),
    [trips, query],
  );
  const total = trips.reduce((n, t) => n + t.countries.length, 0);
  const allLegs = useMemo(() => trips.flatMap((t) => t.legs), [trips]);
  const grouped = scope === "all";

  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex shrink-0 flex-col gap-3 px-5 pb-3", titled && "pt-5")}>
        {titled && (
          <div>
            <h2 className="text-xl font-semibold">{tx("common.route")}</h2>
            <p className="text-xs text-muted">
              {grouped ? tr("map.routePanel.summaryGrouped", { trips: trips.length, countries: total }) : tr("map.routePanel.summary", { countries: total })}
            </p>
          </div>
        )}
        <TripTotalsBlock legs={allLegs} />
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("common.searchCountries")} aria-label={tx("map.routePanel.searchLabel")} className="pl-9 pr-9" />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label={tx("map.routePanel.clearSearch")}>
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button variant="secondary" className="shrink-0" onClick={onAdd}>
            <Plus /> {tx("common.add")}
          </Button>
        </div>
      </div>
      {/* Relative so the list's screen-reader labels stay inside its scroll area instead of stretching the page. */}
      <div className="relative min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {groups.map(({ trip, rows }) => (
          <section key={trip.id} aria-label={grouped ? trip.title : undefined}>
            {grouped && rows.length > 0 && (
              <h3 className="sticky top-0 z-[1] flex items-baseline justify-between gap-2 bg-surface px-2 pb-1 pt-3 text-[13px] font-semibold">
                <span className="truncate">
                  {trip.title}
                  {trip.dream && <span className="ml-1.5 font-normal text-muted">· {tr("map.dream")}</span>}
                </span>
                <span className="shrink-0 text-xs font-normal text-muted">{fmtRangeCompact(trip.start, trip.end)}</span>
              </h3>
            )}
            <ol>
              {rows.map((row) => (
                <CountryRow
                  key={row.country.id}
                  row={row}
                  states={states}
                  open={Boolean(open[row.country.id])}
                  onToggle={() => setOpen((o) => ({ ...o, [row.country.id]: !o[row.country.id] }))}
                  onHoverCountry={onHoverCountry}
                  onHoverLeg={onHoverLeg}
                />
              ))}
            </ol>
          </section>
        ))}
        {total > 0 && groups.every((g) => !g.rows.length) && <p className="px-4 py-10 text-center text-sm text-muted">{tr("map.routePanel.noMatch", { query: query.trim() })}</p>}
        {!total && (
          <p className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted">
            <Earth className="size-6 text-accent" />
            {tx("map.routePanel.clickToAdd")}
          </p>
        )}
      </div>
    </div>
  );
}
