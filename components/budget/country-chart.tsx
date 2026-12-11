"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { ChevronDown, Globe2, List, MapPin, Search } from "lucide-react";
import { cityBars, continentBars, countryBars, GROUPED_MAX, pseudoBars, sortBars, TOP_COUNTRIES, topWithOthers, type BarRow, type BudgetRow, type CountryChartMode, type CountrySort, type ScopeContext, type ScopeTotals } from "@/lib/budget";
import { formatMoney } from "@/lib/money";
import { matchesName } from "@/lib/normalize-name";
import { offsetsOf, visibleRange } from "@/lib/virtual";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

/** Two bars per row, planned (lighter) and spent (solid), on one scale, with the cap marked. */
function BarLine({ row, scale, currency, onToggle, open }: { row: BarRow; scale: number; currency: string; onToggle?: () => void; open?: boolean }) {
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100).toFixed(2)}%`;
  const over = row.cap > 0 && row.committed > row.cap;
  const label = (
    <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
      {onToggle && <ChevronDown className={cn("size-3.5 shrink-0 text-muted transition-transform", open && "rotate-180")} />}
      {row.flag && <span aria-hidden>{row.flag}</span>}
      <span className="truncate">{row.name}</span>
    </span>
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        {onToggle ? (
          <button type="button" onClick={onToggle} aria-expanded={open} className="min-w-0 text-start hover:text-accent">
            {label}
          </button>
        ) : (
          label
        )}
        <span className="num shrink-0 text-xs text-muted">
          {tr("budget.countryChart.plannedSpent", { planned: formatMoney(row.planned, currency, { compact: row.planned >= 100000 }), spent: formatMoney(row.spent, currency, { compact: row.spent >= 100000 }) })}
          {row.cap > 0 && <> / {formatMoney(row.cap, currency, { compact: row.cap >= 100000 })}</>}
          {over && <span className="ms-1 font-semibold text-danger">{tr("budget.capsCard.over", { amount: formatMoney(row.committed - row.cap, currency) })}</span>}
        </span>
      </div>
      <div className="relative flex flex-col gap-0.5" role="img" aria-label={`${row.name}: ${formatMoney(row.planned, currency)} planned, ${formatMoney(row.spent, currency)} spent${row.cap ? `, cap ${formatMoney(row.cap, currency)}` : ""}`}>
        <span className="h-2 rounded-full" style={{ width: pct(row.planned), minWidth: row.planned ? 3 : 0, background: "color-mix(in srgb, var(--planned) 60%, transparent)" }} />
        <span className="h-2 rounded-full" style={{ width: pct(row.spent), minWidth: row.spent ? 3 : 0, background: "var(--visited)" }} />
        {row.cap > 0 && <span className={cn("absolute -inset-y-0.5 w-0.5 rounded-full", over ? "bg-danger" : "bg-ink")} style={{ left: `calc(${pct(row.cap)} - 1px)` }} aria-hidden />}
      </div>
    </div>
  );
}

function Legend() {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap gap-3 text-xs text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px]" style={{ background: "color-mix(in srgb, var(--planned) 60%, transparent)" }} /> {t("budget.planned")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px] bg-visited" /> {t("budget.spent")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-0.5 rounded-full bg-ink" /> {t("countries.detail.cap")}
      </span>
    </div>
  );
}

const ROW_HEIGHT = 52;

/** Every country, searchable and sortable; only the rows on screen are drawn. */
function AllCountries({ rows, currency, onOpenChange }: { rows: BarRow[]; currency: string; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CountrySort>("committed");
  const [scrollTop, setScrollTop] = useState(0);
  // The list is at most 480 px tall (60vh on short screens): drawing that many rows is always enough.
  const viewHeight = 480;
  const list = useMemo(() => sortBars(rows.filter((r) => !query.trim() || matchesName(r.name, query)), sort), [rows, query, sort]);
  const scale = Math.max(1, ...list.map((r) => Math.max(r.committed, r.cap)));
  const offsets = useMemo(() => offsetsOf(list.map(() => ROW_HEIGHT)), [list]);
  const { from, to } = visibleRange(offsets, scrollTop, viewHeight);
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} title={t("budget.countryChart.all", { countries: tr("units.countries", { count: rows.length }) })} description={t("budget.countryChart.allDescription")}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("budget.capsCard.search")} className="ps-9" aria-label={t("budget.capsCard.search")} />
          </div>
          <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as CountrySort)} aria-label={t("budget.countryChart.sortBy")} className="w-44">
            <option value="committed">{t("budget.countryChart.sortCommitted")}</option>
            <option value="spent">{t("budget.countryChart.sortSpent")}</option>
            <option value="usage">{t("budget.countryChart.sortUsage")}</option>
            <option value="name">{t("budget.countryChart.sortName")}</option>
          </NativeSelect>
        </div>
        <div onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="relative h-[min(60vh,480px)] overflow-y-auto pe-2">
          {list.length ? (
            <div style={{ height: offsets.at(-1) }} className="relative">
              {list.slice(from, to).map((r, i) => (
                <div key={r.key} className="absolute inset-x-0" style={{ top: offsets[from + i], height: ROW_HEIGHT }}>
                  <BarLine row={r} scale={scale} currency={currency} />
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted">{t("budget.caps.noMatch")}</p>
          )}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

/**
 * "Planned vs spent per country", scaled to the trip: one country shows its cities; up to twelve show
 * grouped bars; more show the top ten and "Others", with "Show all". Any trip with countries on more than
 * one continent can roll up by continent.
 */
export function CountryChart({ scopes, expenses, cities, ctx, currency }: { scopes: ScopeTotals[]; expenses: BudgetRow[]; cities: { id: string; name: string; trip_country_id: string }[]; ctx: ScopeContext; currency: string }) {
  const t = useTranslations();
  const countries = useMemo(() => countryBars(scopes), [scopes]);
  const pseudo = useMemo(() => pseudoBars(scopes), [scopes]);
  const single = countries.length === 1 ? countries[0]! : null;
  const continents = useMemo(() => continentBars(countries), [countries]);
  const [mode, setMode] = useState<CountryChartMode>(single ? "city" : "country");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const toggle = (key: string) => setExpanded((s) => new Set(s.has(key) ? [...s].filter((k) => k !== key) : [...s, key]));

  if (!countries.length && !pseudo.length) return <p className="py-10 text-center text-sm text-muted">{t("budget.countryChart.linkExpenses")}</p>;

  const effective: CountryChartMode = mode === "city" && !single ? "country" : mode === "continent" && continents.length < 2 && countries.length <= GROUPED_MAX ? "country" : mode;
  let rows: BarRow[];
  if (effective === "city" && single) rows = [...cityBars(expenses, cities, single.key, ctx), ...pseudo];
  else if (effective === "continent") rows = [...continents, ...pseudo];
  else if (countries.length > GROUPED_MAX) {
    const { top, others } = topWithOthers(countries, TOP_COUNTRIES);
    rows = [...top, ...(others ? [others] : []), ...pseudo];
  } else rows = [...countries, ...pseudo];
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.committed, r.cap)), ...rows.flatMap((r) => (expanded.has(r.key) ? (r.children ?? []).map((c) => Math.max(c.committed, c.cap)) : [])));

  const options: { value: CountryChartMode; label: string; icon: React.ReactNode }[] = [
    ...(single ? [{ value: "city" as const, label: t("budget.countryChart.byCity"), icon: <MapPin /> }] : []),
    { value: "country", label: t("budget.countryChart.byCountry"), icon: <List /> },
    ...(continents.length > 1 || countries.length > GROUPED_MAX ? [{ value: "continent" as const, label: t("budget.capsCard.byContinent"), icon: <Globe2 /> }] : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Legend />
        {options.length > 1 && <Segmented size="sm" value={effective} onChange={setMode} options={options} />}
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-col gap-2">
            <BarLine row={r} scale={scale} currency={currency} onToggle={r.children?.length ? () => toggle(r.key) : undefined} open={expanded.has(r.key)} />
            {expanded.has(r.key) && r.children && (
              <ul className="ms-4 flex max-h-72 flex-col gap-2.5 overflow-y-auto border-s border-border ps-3 pe-2">
                {r.children.map((c) => (
                  <li key={c.key}>
                    <BarLine row={c} scale={scale} currency={currency} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {countries.length > GROUPED_MAX && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll(true)}>
          <List /> {t("budget.capsCard.showAll", { count: countries.length })}
        </Button>
      )}
      {showAll && <AllCountries rows={countries} currency={currency} onOpenChange={setShowAll} />}
    </div>
  );
}
