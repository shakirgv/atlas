"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarSearch, ChevronDown, ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react";
import { JetLagChip } from "@/components/route/jetlag-chip";
import { TransportChip } from "@/components/route/transport-chip";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { fmtRangeCompact, todayIso } from "@/lib/dates";
import { currentStop, filterStops, regionGroups, stopOnDate, type CityStop, type CountryStop, type LegLine, type RegionGroup, type RouteView, type StopFilter } from "@/lib/route-view";
import { cn } from "@/lib/utils";
import { offsetsOf, visibleRange } from "@/lib/virtual";
import { BookingState, ReturnLeg } from "./route-legs";

type Item =
  | { kind: "group"; key: string; group: RegionGroup }
  | { kind: "stop"; key: string; stop: CountryStop; index: number }
  | { kind: "city"; key: string; city: CityStop }
  | { kind: "back"; key: string; leg: LegLine };

/** Fixed heights, so a row's place is known without drawing the rows before it. */
const HEIGHT = { group: 56, stop: 80, city: 56, back: 72 } as const;

/** The thin line into a stop. */
function LegLineRow({ leg, tripId }: { leg: LegLine | null; tripId: string }) {
  const t = useTranslations();
  if (!leg) return <div className="h-6" />;
  return (
    <div className="flex h-6 items-center gap-2 overflow-hidden ps-8">
      <span className="h-full w-px bg-border" aria-hidden />
      <TransportChip compact mode={leg.mode} note={leg.note} owner={leg.owner} toName={leg.toName} />
      {leg.fromHome && <span className="truncate text-[11px] text-muted">{t("trips.route.from", { place: leg.fromName })}</span>}
      <BookingState leg={leg} tripId={tripId} quiet />
      <JetLagChip short jetlag={leg.jetlag} from={leg.fromName} className="h-5 px-2 text-[11px]" />
    </div>
  );
}

/**
 * The route of a long trip: stretches by continent that fold away, and only the rows on screen are drawn.
 * Search and region are shared with the countries below.
 */
export function CompactRoute({
  route,
  tripId,
  filter,
  onFilter,
  regions,
  focus,
}: {
  route: RouteView;
  tripId: string;
  filter: StopFilter;
  onFilter: (next: StopFilter) => void;
  regions: string[];
  focus: { id: string; n: number } | null;
}) {
  const t = useTranslations();
  const groups = useMemo(() => regionGroups(route.stops), [route.stops]);
  const [open, setOpen] = useState<Set<string>>(() => {
    const now = currentStop(route.stops, todayIso());
    return new Set(groups.filter((g) => g.stops.some((s) => s.id === now?.id)).map((g) => g.key));
  });
  const [openStops, setOpenStops] = useState<Set<string>>(() => new Set());
  const [flash, setFlash] = useState<string | null>(null);
  const [jump, setJump] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(560);
  const scroller = useRef<HTMLDivElement>(null);
  const filtering = Boolean(filter.query.trim() || filter.region);

  const { items, offsets } = useMemo(() => {
    const matched = new Set(filterStops(route.stops, filter).map((s) => s.id));
    const number = new Map(route.stops.map((s, i) => [s.id, i]));
    const list: Item[] = [];
    const q = filter.query.trim().toLowerCase();
    for (const group of groups) {
      const stops = group.stops.filter((s) => matched.has(s.id));
      if (!stops.length) continue;
      list.push({ kind: "group", key: `g:${group.key}`, group });
      // A search shows what it found, folded or not.
      if (!filtering && !open.has(group.key)) continue;
      for (const stop of stops) {
        list.push({ kind: "stop", key: stop.id, stop, index: number.get(stop.id)! });
        const byCity = q !== "" && !stop.name.toLowerCase().includes(q);
        if (openStops.has(stop.id) || byCity) for (const city of stop.cities) list.push({ kind: "city", key: city.id, city });
      }
    }
    if (route.back && !filtering) list.push({ kind: "back", key: "back", leg: route.back });
    return { items: list, offsets: offsetsOf(list.map((i) => HEIGHT[i.kind])) };
  }, [route, groups, filter, filtering, open, openStops]);

  const total = offsets.at(-1) ?? 0;
  const { from, to } = visibleRange(offsets, scrollTop, viewHeight);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setViewHeight(entry.contentRect.height));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A request to show one stop: open its stretch first, then scroll once the rows exist.
  const [target, setTarget] = useState<{ id: string; n: number } | null>(null);
  const reveal = useCallback(
    (id: string) => {
      const group = groups.find((g) => g.stops.some((s) => s.id === id));
      if (!group) return;
      setOpen((prev) => new Set(prev).add(group.key));
      setTarget((prev) => ({ id, n: (prev?.n ?? 0) + 1 }));
    },
    [groups],
  );
  const [seen, setSeen] = useState(focus);
  if (focus !== seen) {
    setSeen(focus);
    if (focus) reveal(focus.id);
  }
  const done = useRef(0);
  useEffect(() => {
    if (!target || done.current === target.n) return;
    const index = items.findIndex((i) => i.kind === "stop" && i.stop.id === target.id);
    const el = scroller.current;
    if (!el) return;
    if (index < 0) {
      // Hidden by the current search: clear it, and this runs again.
      if (filtering) onFilter({ query: "", region: "" });
      return;
    }
    done.current = target.n;
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    el.scrollTop = Math.max(0, offsets[index]! - 56);
    const on = setTimeout(() => setFlash(target.id), 0);
    const off = setTimeout(() => setFlash(null), 1600);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [target, items, offsets, filtering, onFilter]);

  const toggle = (set: (fn: (prev: Set<string>) => Set<string>) => void, key: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="sticky top-14 z-20 -mx-1 flex flex-wrap items-center gap-2 bg-surface px-1 py-2 md:top-16">
        <div className="relative min-w-0 flex-1 basis-40 sm:basis-48">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input type="search" aria-label={t("trips.route.searchStops")} placeholder={t("trips.route.searchStops")} className="ps-9" value={filter.query} onChange={(e) => onFilter({ ...filter, query: e.target.value })} />
        </div>
        <NativeSelect aria-label={t("common.region")} value={filter.region} onChange={(e) => onFilter({ ...filter, region: e.target.value })} className="w-32 shrink-0 sm:w-40">
          <option value="">{t("common.allRegions")}</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </NativeSelect>
        <label className="relative flex items-center gap-1.5 text-xs text-muted">
          <CalendarSearch className="size-4" aria-hidden />
          <span className="sr-only">{t("trips.route.jumpToDate")}</span>
          <Input
            type="date"
            aria-label={t("trips.route.jumpToDate")}
            value={jump}
            className="w-36"
            onChange={(e) => {
              setJump(e.target.value);
              const stop = /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value >= "1900" ? stopOnDate(route.stops, e.target.value) : null;
              if (stop) reveal(stop.id);
            }}
          />
        </label>
        <span className="ms-auto flex shrink-0">
          <Button size="sm" variant="ghost" onClick={() => setOpen(new Set(groups.map((g) => g.key)))}>
            <ChevronsUpDown /> <span className="max-sm:sr-only">{t("common.expandAll")}</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={() => (setOpen(new Set()), setOpenStops(new Set()))}>
            <ChevronsDownUp /> <span className="max-sm:sr-only">{t("common.collapseAll")}</span>
          </Button>
        </span>
      </div>

      {!items.length && <p className="py-6 text-center text-sm text-muted">{t("trips.route.noStopMatch")}</p>}

      <div ref={scroller} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="max-h-[70vh] overflow-y-auto overscroll-contain" style={{ height: total }} data-testid="compact-route">
        <div className="relative" style={{ height: total }}>
          {items.slice(from, to).map((item, i) => (
            <div key={item.key} className="absolute inset-x-0 overflow-hidden px-0.5" style={{ top: offsets[from + i], height: HEIGHT[item.kind] }}>
              {item.kind === "group" ? (
                <button
                  type="button"
                  aria-expanded={filtering || open.has(item.group.key)}
                  onClick={() => toggle(setOpen, item.group.key)}
                  className="mt-1 flex h-12 w-full items-center gap-2 rounded-xl bg-surface-2 px-3 text-start ring-1 ring-border hover:bg-ink/[0.04]"
                >
                  <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", !filtering && !open.has(item.group.key) && "-rotate-90")} />
                  <span className="shrink-0 font-semibold">{item.group.region}</span>
                  <span className="num min-w-0 truncate text-xs text-muted">{fmtRangeCompact(item.group.from, item.group.to) || t("common.noDates")}</span>
                  <span className="num ms-auto shrink-0 text-xs text-muted">
                    {tr("units.countries", { count: item.group.stops.length })}
                    {item.group.days ? ` · ${tr("units.days", { count: item.group.days })}` : ""}
                  </span>
                </button>
              ) : item.kind === "stop" ? (
                <>
                  <LegLineRow leg={item.stop.leg} tripId={tripId} />
                  <div className={cn("flex h-[52px] items-center gap-2 rounded-xl bg-surface px-2 ring-1 ring-inset ring-border", flash === item.stop.id && "ring-2 ring-accent")}>
                    <span className="num w-8 shrink-0 text-center text-xs text-muted">{item.index + 1}</span>
                    <Link href={`/countries/${item.stop.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="text-xl leading-none">{item.stop.flag}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{item.stop.name}</span>
                        <span className="num truncate text-xs text-muted">
                          {fmtRangeCompact(item.stop.arrive, item.stop.depart) || t("common.noDates")}
                          {item.stop.days ? ` · ${tr("units.days", { count: item.stop.days })}` : ""}
                        </span>
                      </span>
                    </Link>
                    {item.stop.cities.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={openStops.has(item.stop.id)}
                        aria-label={openStops.has(item.stop.id) ? tr("trips.route.hideCities", { name: item.stop.name }) : tr("trips.route.showCities", { name: item.stop.name })}
                        onClick={() => toggle(setOpenStops, item.stop.id)}
                        className="flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-muted hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5"
                      >
                        <span className="num">{tr("units.cities", { count: item.stop.cities.length })}</span>
                        <ChevronDown className={cn("size-4 transition-transform", !openStops.has(item.stop.id) && "-rotate-90")} />
                      </button>
                    )}
                  </div>
                </>
              ) : item.kind === "city" ? (
                <div className="ms-8 border-s-2 border-border ps-3">
                  {item.city.leg ? (
                    <div className="flex h-6 items-center gap-2 overflow-hidden">
                      <TransportChip compact mode={item.city.leg.mode} note={item.city.leg.note} owner={item.city.leg.owner} toName={item.city.name} />
                      <BookingState leg={item.city.leg} tripId={tripId} quiet />
                    </div>
                  ) : (
                    <div className="h-6" />
                  )}
                  <Link href={`/cities/${item.city.id}`} className="flex h-8 items-center justify-between gap-3 rounded-lg px-2 hover:bg-ink/[0.04]">
                    <span className="truncate text-sm">{item.city.name}</span>
                    <span className="num shrink-0 text-xs text-muted">
                      {[fmtRangeCompact(item.city.arrive, item.city.depart), item.city.nights != null ? tr("units.nights", { count: item.city.nights }) : null].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                </div>
              ) : (
                <ReturnLeg leg={item.leg} tripId={tripId} className="mt-2" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
