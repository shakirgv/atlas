"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, LayoutGrid, Search, Table2 } from "lucide-react";
import { CountryCard } from "@/components/cards/cards";
import { SectionTitle } from "@/components/common/page-header";
import { GeoStatusChip } from "@/components/common/status-chip";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { fmtRangeCompact } from "@/lib/dates";
import { CARD_GRID_UP_TO, filterStops, type CountryStop, type StopFilter } from "@/lib/route-view";
import { GEO_STATUS_META } from "@/lib/status";
import { cn, gradientFor } from "@/lib/utils";
import { WideCountryCard } from "./wide-country-card";

const PAGE = 24;
const VIEWS = ["grid", "table"] as const;

type Column = "number" | "country" | "region" | "dates" | "days" | "cities" | "places" | "status";
type Numbered = CountryStop & { number: number };

const COLUMNS: { key: Column; label: string; value: (s: Numbered) => string | number; right?: boolean }[] = [
  { key: "number", label: "#", value: (s) => s.number },
  { key: "country", get label() { return tr("entry.table.colCountry"); }, value: (s) => s.name },
  { key: "region", get label() { return tr("common.region"); }, value: (s) => s.region },
  { key: "dates", get label() { return tr("countries.editDialog.dates"); }, value: (s) => s.arrive ?? "9999" },
  { key: "days", get label() { return tr("dateShift.days"); }, value: (s) => s.days, right: true },
  { key: "cities", get label() { return tr("countries.tabs.cities"); }, value: (s) => s.cities.length, right: true },
  { key: "places", get label() { return tr("countries.tabs.places"); }, value: (s) => s.places, right: true },
  { key: "status", get label() { return tr("entry.table.colStatus"); }, value: (s) => GEO_STATUS_META[s.display].label },
];

function SmallCard({ s }: { s: Numbered }) {
  const t = useTranslations();
  return (
    <li>
      <Link href={`/countries/${s.id}`} className="card card-hover flex h-full items-center gap-3 p-2.5">
        <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl text-2xl" style={{ background: gradientFor(s.code) }}>
          {s.coverUrl ? <img src={s.coverUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" /> : null}
          <span className="relative drop-shadow-[0_0_2px_rgb(0_0_0/0.5)]">{s.flag}</span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{s.name}</span>
          <span className="num truncate text-xs text-muted">{fmtRangeCompact(s.arrive, s.depart) || t("common.noDates")}</span>
          <span className="num truncate text-xs text-muted">
            {s.days ? `${tr("units.days", { count: s.days })} · ` : ""}
            {tr("units.cities", { count: s.cities.length })}
          </span>
        </span>
      </Link>
    </li>
  );
}

function CountryTable({ rows, sort, onSort }: { rows: Numbered[]; sort: { key: Column; up: boolean }; onSort: (key: Column) => void }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.up ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", c.right && "text-right")}>
                <button type="button" onClick={() => onSort(c.key)} className="inline-flex items-center gap-1 hover:text-ink">
                  {c.label}
                  {sort.key === c.key && (sort.up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((s) => (
            <tr key={s.id} className="hover:bg-ink/[0.03] dark:hover:bg-white/[0.03]">
              <td className="num px-3 py-2 text-muted">{s.number}</td>
              <td className="px-3 py-2">
                <Link href={`/countries/${s.id}`} className="flex items-center gap-2 font-medium">
                  <span aria-hidden>{s.flag}</span> {s.name}
                </Link>
              </td>
              <td className="px-3 py-2 text-muted">{s.region}</td>
              <td className="num whitespace-nowrap px-3 py-2 text-muted">{fmtRangeCompact(s.arrive, s.depart) || "—"}</td>
              <td className="num px-3 py-2 text-right">{s.days || "—"}</td>
              <td className="num px-3 py-2 text-right">{s.cities.length}</td>
              <td className="num px-3 py-2 text-right">{s.places}</td>
              <td className="px-3 py-2">
                <GeoStatusChip status={s.display} size="sm" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The countries under the route: wide cards for one or two, photo cards for a few, a dense grid or a table for many. */
export function TripCountries({ stops, filter, onFilter, regions }: { stops: CountryStop[]; filter: StopFilter; onFilter: (next: StopFilter) => void; regions: string[] }) {
  const t = useTranslations();
  const big = stops.length > CARD_GRID_UP_TO;
  const [view, setView] = useStoredChoice("atlas.trip.countries", VIEWS);
  const [sort, setSort] = useState<{ key: Column; up: boolean }>({ key: "number", up: true });
  const [shown, setShown] = useState(PAGE);
  const numbered = useMemo(() => stops.map((s, i) => ({ ...s, number: i + 1 })), [stops]);
  const matched = useMemo(() => (big ? (filterStops(numbered, filter) as Numbered[]) : numbered), [big, numbered, filter]);
  const rows = useMemo(() => {
    if (view !== "table") return matched;
    const column = COLUMNS.find((c) => c.key === sort.key)!;
    return [...matched].sort((a, b) => {
      const x = column.value(a);
      const y = column.value(b);
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return (sort.up ? order : -order) || a.number - b.number;
    });
  }, [matched, sort, view]);

  return (
    <section aria-labelledby="countries-title">
      <SectionTitle
        action={
          <Link href="/countries" className="flex items-center gap-1 text-sm font-medium text-accent">
            {t("common.allCountries")} <ArrowRight className="size-4" />
          </Link>
        }
      >
        <span id="countries-title">{t("common.countries")}</span>
      </SectionTitle>

      {stops.length <= 2 ? (
        <div className="flex flex-col gap-4">
          {stops.map((s) => (
            <WideCountryCard key={s.id} s={s} />
          ))}
        </div>
      ) : !big ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-4">
          {stops.map((s) => (
            <CountryCard key={s.id} c={{ id: s.id, name: s.name, code: s.code, flag: s.flag, display: s.display, cover_url: s.coverUrl, arrive_date: s.arrive, depart_date: s.depart, trip_title: "" }} cityCount={s.cities.length} dayCount={s.itineraryDays} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input type="search" aria-label={t("entry.table.searchCountries")} placeholder={t("trips.countriesSection.searchPlaceholder")} className="pl-9" value={filter.query} onChange={(e) => (setShown(PAGE), onFilter({ ...filter, query: e.target.value }))} />
            </div>
            <NativeSelect aria-label={t("trips.countriesSection.filterByRegion")} value={filter.region} onChange={(e) => (setShown(PAGE), onFilter({ ...filter, region: e.target.value }))} className="w-40 max-sm:flex-1">
              <option value="">{t("common.allRegions")}</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
            <Segmented
              value={view}
              onChange={(v) => (setShown(PAGE), setView(v))}
              options={[
                { value: "grid", label: t("trips.toolbar.viewGrid"), icon: <LayoutGrid /> },
                { value: "table", label: t("common.viewTable"), icon: <Table2 /> },
              ]}
            />
          </div>
          {!rows.length ? (
            <p className="py-6 text-center text-sm text-muted">{t("trips.countriesSection.noMatch")}</p>
          ) : view === "grid" ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-3">
              {rows.slice(0, shown).map((s) => (
                <SmallCard key={s.id} s={s} />
              ))}
            </ul>
          ) : (
            <CountryTable rows={rows.slice(0, shown)} sort={sort} onSort={(key) => setSort((s) => ({ key, up: s.key === key ? !s.up : true }))} />
          )}
          {rows.length > shown && (
            <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)} className="self-center">
              {t("common.showMoreCount", { count: Math.min(PAGE, rows.length - shown) })}
              <span className="num text-muted">
                {t("trips.countriesSection.shownOf", { shown, total: rows.length })}
              </span>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
