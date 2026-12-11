"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { countryTabHref } from "@/lib/country-tabs";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, CircleAlert, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { continentLabel, continentOfCountry, SEVEN_CONTINENTS } from "@/lib/continents";
import { fmtDate, fmtRange } from "@/lib/dates";
import { entryDisplayStatus, needsAttention, passportWarningOf, requirementText, rowWarnings, type EntryRow } from "@/lib/entry";
import { offsetsOf, visibleRange } from "@/lib/virtual";
import { suggestionSourceText, suggestionText, visaSuggestion } from "@/lib/visa-suggestions";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Checkbox, FilterChip, Switch } from "@/components/ui/misc";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/common/empty-state";
import { EntryDisplayChip } from "./entry-chips";
import { EntryBulkBar } from "./entry-bulk-bar";
import { passportBanners, sortEntryRows, type EntrySort, type EntryTrip } from "@/lib/entry-table";
import { planningPrefs } from "@/lib/format";

type Filter = "all" | "attention" | "ready" | "to_apply" | "applied";
type Sort = EntrySort;
export type { EntryTrip };

const FILTERS: { value: Filter; label: string; test: (r: EntryRow) => boolean }[] = [
  { value: "all", get label() { return tr("common.all"); }, test: () => true },
  { value: "attention", get label() { return tr("entry.table.needsAttention"); }, test: needsAttention },
  { value: "ready", get label() { return tr("entry.ready"); }, test: (r) => entryDisplayStatus(r) === "ready" },
  { value: "to_apply", get label() { return tr("entry.status.toApply"); }, test: (r) => r.status === "to_apply" },
  { value: "applied", get label() { return tr("entry.status.applied"); }, test: (r) => r.status === "applied" },
];

const SORTS: { value: Sort; label: string }[] = [
  { value: "route", get label() { return tr("entry.table.sortRoute"); } },
  { value: "country", get label() { return tr("entry.table.colCountry"); } },
  { value: "status", get label() { return tr("entry.table.colStatus"); } },
  { value: "verified", get label() { return tr("entry.table.sortVerified"); } },
];

const ALL_TRIPS = "__all";
const ALL_CONTINENTS = "__all";
const OTHER = "Other";

type Item = { kind: "group"; key: string; label: string; ids: string[] } | { kind: "row"; r: EntryRow };

const GROUP_H = 44;
const ROW_H = 64;
const ROW_H_MOBILE = 168;

/** Documents tab "Visas & entry": every trip country, filtered, sorted, grouped and virtualized. */
export function EntryTable({
  rows: allRows,
  trips,
  defaultTrip,
  showTrip,
  passportCountry,
  suggestionsOn,
}: {
  rows: EntryRow[];
  trips: EntryTrip[];
  /** The sidebar's trip, or null for all trips. */
  defaultTrip: string | null;
  showTrip?: boolean;
  passportCountry: string | null;
  suggestionsOn: boolean;
}) {
  const tx = useTranslations();
  const desktop = useMediaQuery("(min-width: 768px)", true);
  const [filter, setFilter] = useState<Filter>("all");
  const [trip, setTrip] = useState<string>(defaultTrip ?? ALL_TRIPS);
  const [withDream, setWithDream] = useState(() => planningPrefs().showDreamTrips);
  const [query, setQuery] = useState("");
  const [continent, setContinent] = useState<string>(ALL_CONTINENTS);
  const [grouped, setGrouped] = useState(false);
  const [sort, setSort] = useState<Sort>("route");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const tripRows = useMemo(() => (trip === ALL_TRIPS ? allRows.filter((r) => withDream || !r.dream) : allRows.filter((r) => r.tripId === trip)), [allRows, trip, withDream]);
  const dreamCount = allRows.filter((r) => r.dream).length;
  const banners = useMemo(() => passportBanners(tripRows), [tripRows]);
  const q = query.trim().toLowerCase();
  const narrowed = useMemo(
    () => tripRows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.code.toLowerCase() === q) && (continent === ALL_CONTINENTS || (continentOfCountry(r.code) ?? OTHER) === continent)),
    [tripRows, q, continent],
  );
  const active = FILTERS.find((f) => f.value === filter)!;
  const visible = useMemo(() => sortEntryRows(narrowed.filter(active.test), sort, trips), [narrowed, active, sort, trips]);
  const multiTrip = showTrip || trip === ALL_TRIPS;

  const items = useMemo<Item[]>(() => {
    if (!grouped) return visible.map((r) => ({ kind: "row", r }));
    const groups = new Map<string, EntryRow[]>();
    for (const r of visible) {
      const c = continentOfCountry(r.code) ?? OTHER;
      groups.set(c, [...(groups.get(c) ?? []), r]);
    }
    const order = [...SEVEN_CONTINENTS, OTHER];
    return [...groups.entries()]
      .sort(([a], [b]) => order.indexOf(a as never) - order.indexOf(b as never))
      .flatMap(([c, list]): Item[] => [{ kind: "group", key: c, label: c === OTHER ? tx("budget.scopes.other") : continentLabel(c), ids: list.map((r) => r.tripCountryId) }, ...(collapsed.has(c) ? [] : list.map((r): Item => ({ kind: "row", r })))]);
  }, [visible, grouped, collapsed]);

  const offsets = useMemo(() => offsetsOf(items.map((i) => (i.kind === "group" ? GROUP_H : desktop ? ROW_H : ROW_H_MOBILE))), [items, desktop]);
  const total = offsets.at(-1) ?? 0;
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(800);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewHeight(el.clientHeight || 800));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { from, to } = visibleRange(offsets, scrollTop, viewHeight);

  const visibleIds = visible.map((r) => r.tripCountryId);
  const toggle = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const stateOf = (ids: string[]) => {
    const n = ids.filter((id) => selected.has(id)).length;
    return n === 0 ? false : n === ids.length ? true : ("indeterminate" as const);
  };
  const chosen = allRows.filter((r) => selected.has(r.tripCountryId));

  if (!allRows.length) {
    return <EmptyState icon={ShieldCheck} title={tx("entry.table.emptyTitle")} description={tx("entry.table.emptyDescription")} />;
  }

  const tripOptions = [{ value: ALL_TRIPS, label: tx("entry.table.allTrips") }, ...trips.map((t) => ({ value: t.id, label: t.dream ? tx("entry.table.dreamTrip", { trip: t.title }) : t.title }))];
  const continentOptions = [{ value: ALL_CONTINENTS, label: tx("entry.table.allContinents") }, ...[...SEVEN_CONTINENTS, OTHER].filter((c) => tripRows.some((r) => (continentOfCountry(r.code) ?? OTHER) === c)).map((c) => ({ value: c, label: c === OTHER ? tx("budget.scopes.other") : continentLabel(c) }))];

  return (
    <div className="flex flex-col gap-4">
      {banners.map((b) => (
        <div key={b.key} role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" />
          <p className="font-medium">{b.text}</p>
        </div>
      ))}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("entry.table.searchCountries")} aria-label={tx("entry.table.searchCountries")} className="ps-9" />
        </label>
        <Combobox value={trip} onChange={setTrip} options={tripOptions} placeholder={tx("entry.table.allTrips")} searchPlaceholder={tx("trips.toolbar.searchLabel")} emptyText={tx("documents.form.noSuchTrip")} aria-label={tx("entry.table.trip")} />
        <Combobox value={continent} onChange={setContinent} options={continentOptions} placeholder={tx("entry.table.allContinents")} searchPlaceholder={tx("entry.table.searchContinents")} emptyText={tx("entry.table.noSuchContinent")} aria-label={tx("entry.table.continent")} />
        <Combobox value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS} placeholder={tx("countries.sort")} searchPlaceholder={tx("entry.table.sortBy")} emptyText={tx("entry.table.noSuchOrder")} aria-label={tx("entry.table.sortBy")} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label={tx("entry.table.filter")}>
          {FILTERS.map((f) => (
            <FilterChip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label} <span className="num text-xs opacity-60">{narrowed.filter(f.test).length}</span>
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted">
          <label className="flex items-center gap-2">
            <Switch checked={grouped} onCheckedChange={setGrouped} aria-label={tx("entry.table.groupByContinent")} /> {tx("entry.table.groupByContinent")}
          </label>
          {dreamCount > 0 && trip === ALL_TRIPS && (
            <label className="flex items-center gap-2">
              <Switch checked={withDream} onCheckedChange={setWithDream} aria-label={tx("entry.table.includeDream")} />
              {tx("entry.table.includeDream")} <span className="num text-xs opacity-60">{dreamCount}</span>
            </label>
          )}
        </div>
      </div>
      {visible.length ? (
        <div className="card overflow-hidden" role="table" aria-label={tx("entry.table.label")} aria-rowcount={visible.length}>
          <div role="row" className="hidden items-center gap-2 border-b border-border px-4 py-2.5 text-xs text-muted md:grid md:grid-cols-[1.25rem_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_1rem]">
            <span role="columnheader">
              <Checkbox checked={stateOf(visibleIds)} onCheckedChange={(v) => toggle(visibleIds, v === true)} aria-label={tx("entry.table.selectAllShown")} />
            </span>
            <span role="columnheader" className="font-medium">{tx("entry.table.colCountry")}</span>
            <span role="columnheader" className="font-medium">{tx("entry.table.colDates")}</span>
            <span role="columnheader" className="font-medium">{tx("entry.requirementLabel")}</span>
            <span role="columnheader" className="font-medium">{tx("entry.table.colStatus")}</span>
            <span role="columnheader" className="font-medium">{tx("entry.table.colVerified")}</span>
            <span />
          </div>
          <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-sm md:hidden">
            <Checkbox checked={stateOf(visibleIds)} onCheckedChange={(v) => toggle(visibleIds, v === true)} aria-label={tx("entry.table.selectAllShown")} />
            <span className="text-muted">{tx("entry.table.selectAll")}</span>
          </div>
          <div ref={scroller} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="max-h-[70vh] overflow-y-auto overscroll-contain" data-testid="entry-table">
            <div className="relative" style={{ height: total }}>
              {items.slice(from, to).map((item, i) => {
                const top = offsets[from + i]!;
                if (item.kind === "group") {
                  const open = !collapsed.has(item.key);
                  return (
                    <div key={`g-${item.key}`} role="row" style={{ top, height: GROUP_H }} className="absolute inset-x-0 flex items-center gap-3 border-b border-border bg-surface-2 px-4 text-sm">
                      <Checkbox checked={stateOf(item.ids)} onCheckedChange={(v) => toggle(item.ids, v === true)} aria-label={tx("entry.table.selectAllIn", { group: item.label })} />
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setCollapsed((s) => {
                          const next = new Set(s);
                          if (next.has(item.key)) next.delete(item.key);
                          else next.add(item.key);
                          return next;
                        })}
                        className="flex flex-1 items-center gap-2 font-medium"
                      >
                        <ChevronDown className={cn("size-4 text-muted transition-transform", !open && "-rotate-90")} />
                        {item.label} <span className="num text-xs font-normal text-muted">{item.ids.length}</span>
                      </button>
                    </div>
                  );
                }
                return (
                  <div key={item.r.tripCountryId} style={{ top, height: desktop ? ROW_H : ROW_H_MOBILE }} className="absolute inset-x-0 border-b border-border">
                    <EntryTableRow r={item.r} showTrip={multiTrip} checked={selected.has(item.r.tripCountryId)} onCheck={(on) => toggle([item.r.tripCountryId], on)} suggestion={item.r.type === "not_checked" ? visaSuggestion(passportCountry, item.r.code, suggestionsOn) : null} />
                  </div>
                );
              })}
            </div>
          </div>
          {chosen.length > 0 && <EntryBulkBar rows={chosen} onClear={() => setSelected(new Set())} />}
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2 px-4 py-8 text-center text-sm text-muted">{tx("entry.table.noMatch")}</p>
      )}
    </div>
  );
}

export function EntryTableRow({ r, showTrip, checked, onCheck, suggestion }: { r: EntryRow; showTrip?: boolean; checked: boolean; onCheck: (on: boolean) => void; suggestion: ReturnType<typeof visaSuggestion> }) {
  const t = useTranslations();
  const display = entryDisplayStatus(r);
  const passport = passportWarningOf(r);
  const first = display === "attention" ? rowWarnings(r).find((w) => w.level !== "info") : null;
  return (
    <div role="row" className="relative grid h-full grid-cols-[1.25rem_minmax(0,1fr)_1rem] content-start gap-x-3 gap-y-1 px-4 py-3 hover:bg-ink/[0.03] md:grid-cols-[1.25rem_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_1rem] md:content-center md:gap-2 md:py-0 dark:hover:bg-white/[0.03]">
      <span role="cell" className="relative z-10 row-span-5 pt-0.5 md:row-span-1 md:pt-0">
        <Checkbox checked={checked} onCheckedChange={(v) => onCheck(v === true)} aria-label={t("entry.table.selectCountry", { country: r.name })} />
      </span>
      <span role="cell" className="flex min-w-0 items-center gap-2.5 font-medium">
        <Link href={countryTabHref(r.tripCountryId, "entry")} className="flex min-w-0 items-center gap-2.5 after:absolute after:inset-0">
          <span className="text-xl leading-none">{r.flag}</span>
          <span className="min-w-0">
            <span className="block truncate">{r.name}</span>
            {showTrip && <span className="block truncate text-xs font-normal text-muted">{r.tripTitle}</span>}
          </span>
        </Link>
        {passport && (
          <Tooltip content={passport.label}>
            <span tabIndex={0} className="relative z-10 rounded text-danger outline-none focus-visible:ring-2 focus-visible:ring-accent">
              <TriangleAlert className="size-4" aria-hidden />
              <span className="sr-only">{passport.label}</span>
            </span>
          </Tooltip>
        )}
      </span>
      <span role="cell" className="col-start-2 text-xs text-muted md:col-start-auto md:text-sm md:text-ink">
        <span className="block truncate">{fmtRange(r.arrive, r.depart)}</span>
        {r.applyBy && <span className="block truncate text-xs font-medium text-[#8a5a10] dark:text-planned">{t("entry.applyByLabel")} {fmtDate(r.applyBy, "dd MMM")}</span>}
      </span>
      <span role="cell" className="col-start-2 min-w-0 text-xs text-muted md:col-start-auto md:text-sm md:text-ink">
        <span className="block truncate">
          {requirementText(r)}
          {r.draft && <span className="text-xs text-muted"> {t("entry.table.draft")}</span>}
        </span>
        {suggestion && (
          <Tooltip content={suggestionSourceText(suggestion)}>
            <span tabIndex={0} className="relative z-10 block truncate text-xs text-muted outline-none focus-visible:ring-2 focus-visible:ring-accent">
              {tr("entry.table.suggested", { requirement: suggestionText(suggestion) })} <span className="sr-only">{suggestionSourceText(suggestion)}</span>
            </span>
          </Tooltip>
        )}
      </span>
      <span role="cell" className="col-start-2 flex min-w-0 flex-col items-start gap-0.5 md:col-start-auto">
        <EntryDisplayChip status={display} />
        {first && <span className="max-w-full truncate text-xs text-muted">{first.label}</span>}
      </span>
      <span role="cell" className="col-start-2 text-xs text-muted md:col-start-auto">
        <span className="md:hidden">{t("entry.table.colVerified")} </span>
        {r.lastVerified ? fmtDate(r.lastVerified) : "never"}
      </span>
      <span role="cell" className="col-start-3 row-start-1 md:col-start-auto md:row-start-auto">
        <ChevronRight className="size-4 text-muted" />
      </span>
    </div>
  );
}
