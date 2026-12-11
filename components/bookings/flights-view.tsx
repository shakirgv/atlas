"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Building2, Clock, DatabaseZap, Download, Flag, Globe2, MoreHorizontal, Plane, PlaneTakeoff, Plus, Ruler, Search, Upload, X } from "lucide-react";
import { airMinutes, countedFlights, flightsCsvRows, flightTotals, flightYears, routeLabel, SEAT_POSITION_LABEL, CABIN_LABEL, FLIGHT_STATUS_LABEL, viewFlight, type FlightRow, type FlightView, type SeatPosition, type Cabin } from "@/lib/flights";
import { fmtMinutes } from "@/lib/booking-time";
import { downloadText, toCsv } from "@/lib/csv";
import { fmtDate } from "@/lib/dates";
import { fmtDistance, fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { StatTile } from "@/components/common/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterChip, Switch } from "@/components/ui/misc";
import { AirlineBadge } from "./airline-badge";
import { FlightsMap, type FlightsMapPick } from "./flights-map";
import { FlightDetail, ImportFlightsDialog, ManualFlightDialog } from "./flight-dialogs";

type SortKey = "date" | "route" | "airline" | "number" | "aircraft" | "duration" | "km" | "seat" | "cabin";

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "date", get label() { return tr("bookings.flights.colDate"); } },
  { key: "route", get label() { return tr("bookings.flights.colRoute"); } },
  { key: "airline", get label() { return tr("bookings.fields.airline"); } },
  { key: "number", get label() { return tr("bookings.flights.colFlight"); } },
  { key: "aircraft", get label() { return tr("bookings.flights.colAircraft"); }, className: "max-lg:hidden" },
  { key: "duration", get label() { return tr("bookings.flights.colDuration"); }, className: "text-right" },
  { key: "km", get label() { return tr("bookings.flights.statDistance"); }, className: "text-right" },
  { key: "seat", get label() { return tr("bookings.fields.seat"); }, className: "max-md:hidden" },
  { key: "cabin", get label() { return tr("bookings.flights.colCabin"); }, className: "max-lg:hidden" },
];

const sortValue = (f: FlightView, k: SortKey): string | number => {
  switch (k) {
    case "date":
      return f.dep_local ?? f.date;
    case "route":
      return routeLabel(f);
    case "airline":
      return (f.airline_name ?? f.airline_code ?? "").toLowerCase();
    case "number":
      return f.flight_number ?? "";
    case "aircraft":
      return (f.aircraft ?? "").toLowerCase();
    case "duration":
      return f.minutes ?? -1;
    case "km":
      return f.km ?? -1;
    case "seat":
      return f.seat ?? "";
    case "cabin":
      return f.cabin ?? "";
  }
};

const searchText = (f: FlightView) =>
  [f.date, f.flight_number, f.airline_name, f.airline_code, f.from_code, f.from_city, f.from_name, f.to_code, f.to_city, f.to_name, f.aircraft, f.seat, f.notes].filter(Boolean).join(" ").toLowerCase();

export function FlightsView({ rows, now: nowIso, simulated, trips, missing, tabs }: { rows: FlightRow[]; now: string; simulated: boolean; trips: { id: string; title: string }[]; missing: boolean; tabs: React.ReactNode }) {
  const t = useTranslations();
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const flights = useMemo(() => rows.map((r) => viewFlight(r, now)), [rows, now]);
  const years = useMemo(() => flightYears(flights), [flights]);
  const [year, setYear] = useState<number | "all">("all");
  const [includeUpcoming, setIncludeUpcoming] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [picked, setPicked] = useState<FlightsMapPick | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<FlightView | "new" | null>(null);
  const [importing, setImporting] = useState(false);

  const opts = { year, includeUpcoming };
  const totals = useMemo(() => flightTotals(flights, { year, includeUpcoming }), [flights, year, includeUpcoming]);
  const counted = useMemo(() => countedFlights(flights, { year, includeUpcoming }), [flights, year, includeUpcoming]);
  const cancelled = flights.filter((f) => f.shown === "cancelled" && (year === "all" || f.date.startsWith(String(year)))).length;

  // The table: the year's flights (upcoming and cancelled ones included, marked), the map pick, the search.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pickIds = picked ? new Set(picked.ids) : null;
    return flights
      .filter((f) => (year === "all" || f.date.startsWith(String(year))) && (includeUpcoming || f.shown !== "upcoming"))
      .filter((f) => !pickIds || pickIds.has(f.id))
      .filter((f) => !q || searchText(f).includes(q))
      .sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      });
  }, [flights, year, includeUpcoming, picked, query, sort]);

  const detail = open ? (flights.find((f) => f.id === open) ?? null) : null;
  const header = (
    <PageHeader
      eyebrow={t("nav.groupPlan")}
      title={t("common.bookings")}
      description={t("bookings.flights.description")}
      actions={
        missing ? undefined : (
          <div className="flex items-center gap-2">
            <Button onClick={() => setEditing("new")}>
              <Plus /> {t("bookings.flights.addFlight")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="icon" aria-label={t("bookings.flights.moreActions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setImporting(true)}>
                  <Upload /> {t("bookings.flights.importCsv")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!flights.length} onSelect={() => downloadText(toCsv(flightsCsvRows(shown)), `flights-${nowIso.slice(0, 10)}.csv`)}>
                  <Download /> {t("bookings.flights.exportCsv")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      }
    />
  );

  if (missing)
    return (
      <PageTransition className="flex flex-col gap-6">
        {header}
        {tabs}
        <EmptyState icon={DatabaseZap} title={t("errors.sqlStepTitle")} description={t("bookings.flights.migrationDescription")} />
      </PageTransition>
    );

  const seat = totals.seat;
  return (
    <PageTransition className="flex flex-col gap-6">
      {header}
      {tabs}
      {simulated ? (
        <p className="rounded-xl border border-planned/40 bg-planned/10 px-3 py-2 text-sm">
          Showing flight statuses as of <strong>{nowIso.slice(0, 16).replace("T", " ")}</strong> (UTC), from the <code>now</code> link parameter. Nothing is saved.
        </p>
      ) : null}
      {!flights.length ? (
        <EmptyState
          icon={Plane}
          title={t("bookings.flights.emptyTitle")}
          description={t("bookings.flights.emptyDescription")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setEditing("new")}>
                <Plus /> {t("bookings.flights.addAFlight")}
              </Button>
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <Upload /> {t("bookings.flights.importCsv")}
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("bookings.flights.yearFilter")}>
              <FilterChip active={year === "all"} onClick={() => setYear("all")}>
                {t("bookings.flights.allYears")}
              </FilterChip>
              {years.map((y) => (
                <FilterChip key={y} active={year === y} onClick={() => setYear(y)}>
                  {y}
                </FilterChip>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-2 text-sm text-muted">
              <Switch checked={includeUpcoming} onCheckedChange={setIncludeUpcoming} aria-label={t("bookings.flights.includeUpcomingLabel")} />
              {t("bookings.flights.includeUpcoming")}
            </label>
          </div>

          <section aria-label={t("bookings.flights.totalsLabel")} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatTile icon={Plane} label={t("bookings.tabs.flights")} value={totals.flights} sub={cancelled ? t("bookings.flightsView.cancelledNotCounted", { cancelled }) : includeUpcoming ? t("bookings.flights.completedAndUpcoming") : t("bookings.flights.completedOnly")} />
            <StatTile icon={Ruler} label={t("bookings.flights.statDistance")} value={totals.km} format={(n) => fmtDistance(n, { digits: 0 })} sub={t("bookings.flights.aroundEarth", { laps: fmtNumber(totals.laps, 2) })} />
            <StatTile icon={Clock} label={t("bookings.flights.statInAir")} value={Math.round(totals.minutes / 6) / 10} format={(n) => `${fmtNumber(n, 1)} h`} sub={totals.flights ? t("bookings.flights.perFlight", { duration: fmtMinutes(totals.minutes / Math.max(1, totals.flights)) }) : " "} />
            <StatTile icon={PlaneTakeoff} label={t("bookings.flights.statAirports")} value={totals.airports} sub=" " />
            <StatTile icon={Building2} label={t("bookings.flights.statAirlines")} value={totals.airlines} sub=" " />
            <StatTile icon={Flag} label={t("bookings.flights.statCountries")} value={totals.countries} sub={t("bookings.flights.flownFromOrTo")} />
          </section>
          <section aria-label={t("bookings.flights.recordsLabel")} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label={t("bookings.flights.longest")} value={totals.longest ? `${routeLabel(totals.longest)} · ${fmtDistance(totals.longest.km, { digits: 0 })}` : "—"} sub={totals.longest ? `${fmtDate(totals.longest.date)}${totals.longest.minutes ? ` · ${fmtMinutes(totals.longest.minutes)}` : ""}` : null} onClick={totals.longest ? () => setOpen(totals.longest!.id) : undefined} />
            <Fact label={t("bookings.flights.mostFlownRoute")} value={totals.topRoute ? totals.topRoute.label : "—"} sub={totals.topRoute ? `${totals.topRoute.count} ${totals.topRoute.count === 1 ? "time" : "times"}, both ways` : null} />
            <Fact label={t("bookings.flights.topAirline")} value={totals.topAirline ? totals.topAirline.name : "—"} sub={totals.topAirline ? `${totals.topAirline.count} ${totals.topAirline.count === 1 ? "flight" : "flights"}` : null} />
            <Fact label={t("bookings.flights.seatPreference")} value={seat ? `${seat.window}% window · ${seat.aisle}% aisle` : "—"} sub={seat ? `From ${seat.known} ${seat.known === 1 ? "flight" : "flights"} with a seat position${seat.middle ? ` · ${seat.middle}% middle` : ""}` : t("bookings.flights.seatNone")} />
          </section>

          <section aria-label={t("bookings.flightsView.flightMap")} className="card overflow-hidden p-0">
            <div className="relative h-[360px] max-md:h-[280px]">
              <FlightsMap flights={counted.length ? counted : flights.filter((f) => f.shown !== "cancelled")} selected={picked?.key ?? null} onPick={setPicked} label={t("bookings.flights.mapLabel")} />
              {picked ? (
                <div className="absolute left-12 top-2 flex items-center gap-2 rounded-full border border-border bg-surface/95 py-1 pl-3 pr-1 text-sm shadow-sm">
                  <span>
                    {picked.kind === "route" ? t("bookings.flights.colRoute") : t("language.alphabet.signs.kk.Әуежай")} <strong>{picked.label}</strong> · {picked.ids.length} {picked.ids.length === 1 ? "flight" : "flights"}
                  </span>
                  <button type="button" onClick={() => setPicked(null)} aria-label={t("bookings.flights.showAll")} className="grid size-6 place-items-center rounded-full hover:bg-ink/5 [&_svg]:size-3.5">
                    <X />
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          <section aria-label={t("bookings.tabs.flights")} className="flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} placeholder={t("bookings.flights.searchPlaceholder")} aria-label={t("bookings.flights.searchLabel")} className="pl-9" />
            </div>
            {!shown.length ? (
              <EmptyState compact icon={Search} title={t("bookings.flights.noMatchTitle")} description={includeUpcoming ? t("bookings.flights.noMatchTryAnother") : t("bookings.flights.noMatchUpcomingHidden")} />
            ) : (
              <div className="card overflow-x-auto p-0">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted">
                      {COLUMNS.map((c) => (
                        <th key={c.key} scope="col" className={cn("px-3 py-2 font-medium", c.className)} aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                          <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : c.key === "date" ? -1 : 1 }))} className="inline-flex items-center gap-1 hover:text-ink [&_svg]:size-3">
                            {c.label}
                            {sort.key === c.key ? sort.dir === 1 ? <ArrowUp /> : <ArrowDown /> : null}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((f) => (
                      <tr key={f.id} onClick={() => setOpen(f.id)} className={cn("cursor-pointer border-b border-border last:border-b-0 hover:bg-surface-2", f.shown === "cancelled" && "text-muted line-through")}>
                        <td className="whitespace-nowrap px-3 py-2">
                          <button type="button" className="text-left font-medium hover:underline" onClick={(e) => (e.stopPropagation(), setOpen(f.id))}>
                            {fmtDate(f.date)}
                          </button>
                          {f.shown !== "completed" ? <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted no-underline">{FLIGHT_STATUS_LABEL[f.shown]}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-medium">{routeLabel(f)}</td>
                        <td className="px-3 py-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <AirlineBadge code={f.airline_code} name={f.airline_name} className="size-6 text-[10px]" />
                            <span className="truncate">{f.airline_name ?? f.airline_code ?? "—"}</span>
                          </span>
                        </td>
                        <td className="num whitespace-nowrap px-3 py-2">{f.flight_number ?? "—"}</td>
                        <td className="px-3 py-2 max-lg:hidden">{f.aircraft ?? "—"}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right">{f.minutes ? fmtMinutes(f.minutes) : "—"}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right">{f.km != null ? fmtDistance(f.km, { digits: 0 }) : "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2 max-md:hidden">{[f.seat, f.seat_position ? SEAT_POSITION_LABEL[f.seat_position as SeatPosition] : null].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="px-3 py-2 max-lg:hidden">{f.cabin ? CABIN_LABEL[f.cabin as Cabin] : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted">
              {shown.length} {shown.length === 1 ? "flight" : "flights"} · {fmtDistance(shown.reduce((s, f) => s + (f.km ?? 0), 0), { digits: 0 })} · {fmtNumber(shown.reduce((s, f) => s + airMinutes(f), 0) / 60, 1)} h
              {opts.year !== "all" ? ` in ${opts.year}` : ""}. Distances are great-circle; durations come from the local times in each airport&apos;s time zone. Airline data: OpenFlights (ODbL).
            </p>
          </section>
        </>
      )}
      {detail ? <FlightDetail flight={detail} onClose={() => setOpen(null)} onEdit={() => (setOpen(null), setEditing(detail))} /> : null}
      {editing ? <ManualFlightDialog flight={editing === "new" ? null : editing} trips={trips} onClose={() => setEditing(null)} /> : null}
      {importing ? <ImportFlightsDialog existing={flights} onClose={() => setImporting(false)} /> : null}
    </PageTransition>
  );
}

function Fact({ label, value, sub, onClick }: { label: string; value: string; sub?: string | null; onClick?: () => void }) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-muted">
        <Globe2 className="size-3.5" aria-hidden />
        {label}
      </span>
      <span className="truncate font-semibold">{value}</span>
      {sub ? <span className="truncate text-xs text-muted">{sub}</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="card card-hover flex min-w-0 flex-col gap-1 p-4 text-left">
      {body}
    </button>
  ) : (
    <div className="card flex min-w-0 flex-col gap-1 p-4">{body}</div>
  );
}
