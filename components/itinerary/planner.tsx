"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { EventsTodayLink, HolidayChip, type DayEvents } from "@/components/events/day-chips";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DndContext, DragOverlay, KeyboardSensor, MeasuringStrategy, PointerSensor, TouchSensor, closestCorners, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ArrowUpDown, CalendarClock, CalendarDays, CalendarRange, Flag, GripVertical, Hotel, List, MapPinned, Plus, Printer, Rows3 } from "lucide-react";
import { toast } from "sonner";
import { addPlaceToDay, deleteStop, linkStopsToBookings, reorderStops, saveStops, updateDay, updateStop, type StopPatch } from "@/actions/itinerary";
import type { CityVM, CountryVM, PlaceVM } from "@/lib/data";
import type { Booking, ItineraryDay, ItineraryItem } from "@/lib/types";
import { cityStayPlace, fromMinutes, geoQueries, legendKinds, locateEntry, planDay, stayPoint, stayQuery, stopMinutes, toMinutes, type EntryLocation, type LatLng, type PlanCity, type PlanEntry, type PlanStop } from "@/lib/day-plan";
import { connectorFor, dayBar, dayHotel, dayIssues, dayLegs, estimateMinutes, legKey, legMode, type Connector, type Issue, type IssueFix, type Leg } from "@/lib/day-schedule";
import { optimizeDay, sequentialTimes, type OptStop } from "@/lib/optimize";
import { haversineKm } from "@/lib/utils";

import { dayCost, foodPerDay, nightsBetween, sunTimes, walkLabel } from "@/lib/day-info";
import { climateKey, weatherFromCode } from "@/lib/climate";
import { FORECAST_LEAD_DAYS } from "@/lib/city-page";
import { formatBase } from "@/lib/place-money";
import type { FxRates } from "@/lib/money";
import { useClimate, useForecasts } from "@/hooks/use-climate";
import { useDayRoutes } from "@/hooks/use-day-routes";
import { ITEM_KIND_META } from "@/lib/item-icons";
import { fmtDate, fmtRange, todayIso } from "@/lib/dates";
import { usePlanGeocode } from "@/hooks/use-plan-geocode";

import { setUrlParam, useOpenSections, useViewParam } from "@/hooks/use-open-sections";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { useEmbedded } from "@/components/common/embedded";
import { PageTransition } from "@/components/common/motion";
import { GenerateDaysButton } from "@/components/itinerary/generate-days-button";
import { MapView } from "@/components/map/map";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import { CompactDayRow, DayCard, type TravelInfo } from "./day-card";
import { CountryPicker, JumpToDay, type CountryLite } from "./planner-pickers";
import type { PinState } from "./stop-row";
import { ConnectorLine, DayBar, DayInfo, type DayInfoData, IssueList, IssuesChip, OptimizeDialog, OverloadNote, type OptimizePreview } from "./day-extras";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { CalendarView } from "./calendar-view";
import { UnscheduledPanel, type PanelPlace } from "./unscheduled-panel";
import { StopForm } from "./stop-form";

const VIEWS = ["detailed", "compact", "calendar"] as const;
type Panel = "map" | "unscheduled";

/** Links found once per visit: a stop matched to a booking is saved as linked, so it stays one row. */
let linkingDone = false;

// A stop leaving an open day moves every day below it, so drop targets are measured throughout the drag.
const MEASURING = { droppable: { strategy: MeasuringStrategy.Always } };

function group(days: ItineraryDay[], items: ItineraryItem[]) {
  const out: Record<string, ItineraryItem[]> = {};
  for (const d of days) out[d.id] = [];
  for (const it of items) (out[it.day_id] ??= []).push(it);
  for (const k of Object.keys(out)) out[k]!.sort((a, b) => a.order_index - b.order_index);
  return out;
}

export function ItineraryPlanner({
  countries,
  country,
  days,
  items,
  cities,
  places,
  bookings,
  shiftDayIds,
  travel = {},
  initialDayId,
  showTripName,
  expenses = [],
  baseCurrency = "USD",
  rates = null,
  dayEvents = {},
}: {
  /** Public holidays and other events by date, from the Events list. */
  dayEvents?: Record<string, DayEvents>;
  /** Planned food spending per city, in the base currency: the food part of a day's cost. */
  expenses?: { category: string; city_id: string | null; kind: string; amount_base: number }[];
  baseCurrency?: string;
  rates?: FxRates | null;
  /** Travel days by date: the route label and the two cities. */
  travel?: Record<string, TravelInfo>;
  countries: CountryLite[];
  country: CountryVM | null;
  days: ItineraryDay[];
  items: ItineraryItem[];
  cities: CityVM[];
  places: PlaceVM[];
  bookings: Booking[];
  shiftDayIds: string[];
  initialDayId: string | null;
  showTripName: boolean;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const router = useRouter();
  const [byDay, setByDay] = useState(() => group(days, items));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [originDay, setOriginDay] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const embedded = useEmbedded();
  const [cityFilter, setCityFilter] = useState(() => searchParams.get("city") ?? "all");
  const activeCity = cities.some((c) => c.id === cityFilter) ? cityFilter : "all";
  const visibleDays = activeCity === "all" ? days : days.filter((d) => d.city_id === activeCity);
  const { open: openDays, toggle, show: showDay } = useOpenSections(initialDayId);
  const today = todayIso();
  const defaultDay = initialDayId ?? visibleDays.find((d) => d.date === today)?.id ?? visibleDays.find((d) => d.date && d.date >= today)?.id ?? visibleDays[0]?.id ?? null;
  const [selected, setSelected] = useState<string | null>(defaultDay);
  const [view, setView] = useViewParam(VIEWS);
  const compact = view === "compact";
  const calendar = view === "calendar";
  const [panel, setPanel] = useState<Panel>("map");
  // A place dragged from the Unscheduled panel.
  const [activePlace, setActivePlace] = useState<PanelPlace | null>(null);
  // Days whose times are recalculated once their new order has been drawn.
  const [retimeDays, setRetimeDays] = useState<string[]>([]);
  // The compact view opens only the selected day, until its header folds it.
  const [folded, setFolded] = useState(false);
  // The stop picked on the map or in the list: ringed in the list, enlarged on the map.
  const [activeStop, setActiveStop] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => setByDay(group(days, items)), 0);
    return () => clearTimeout(t);
  }, [days, items]);

  useEffect(() => {
    if (!initialDayId) return;
    const t = setTimeout(() => document.getElementById(`day-${initialDayId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => clearTimeout(t);
  }, [initialDayId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const findDay = (id: string) => (id.startsWith("day:") ? id.slice(4) : Object.keys(byDay).find((k) => byDay[k]!.some((i) => i.id === id)));
  const activeItem = activeId ? Object.values(byDay).flat().find((i) => i.id === activeId) : null;

  const onDragStart = (e: DragStartEvent) => {
    if (String(e.active.id).startsWith("place:")) return void setActivePlace((e.active.data.current?.place as PanelPlace) ?? null);
    setActiveId(String(e.active.id));
    setOriginDay(findDay(String(e.active.id)) ?? null);
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || String(active.id).startsWith("place:")) return;
    const from = findDay(String(active.id));
    const to = findDay(String(over.id));
    if (!from || !to || from === to) return;
    setByDay((prev) => {
      const item = prev[from]!.find((i) => i.id === active.id);
      if (!item) return prev;
      const target = prev[to]!;
      const overIndex = target.findIndex((i) => i.id === over.id);
      const idx = overIndex >= 0 ? overIndex : target.length;
      return {
        ...prev,
        [from]: prev[from]!.filter((i) => i.id !== active.id),
        [to]: [...target.slice(0, idx), { ...item, day_id: to }, ...target.slice(idx)],
      };
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (String(active.id).startsWith("place:")) {
      setActivePlace(null);
      const place = active.data.current?.place as PanelPlace | undefined;
      const day = over ? findDay(String(over.id)) : undefined;
      if (!place || !day) return;
      const at = (byDay[day] ?? []).findIndex((i) => i.id === over!.id);
      return addPlace(place, day, at >= 0 ? at : null);
    }
    setActiveId(null);
    const day = findDay(String(active.id));
    if (!day) return;
    if (day !== originDay) showDay(day);
    let next = byDay;
    if (over && !String(over.id).startsWith("day:")) {
      const list = byDay[day]!;
      const a = list.findIndex((i) => i.id === active.id);
      const b = list.findIndex((i) => i.id === over.id);
      if (a >= 0 && b >= 0 && a !== b) {
        next = { ...byDay, [day]: arrayMove(list, a, b) };
        setByDay(next);
      }
    }
    const affected = Array.from(new Set([day, originDay].filter(Boolean) as string[]));
    const updates = affected.flatMap((d) => next[d]!.map((i, idx) => ({ id: i.id, day_id: d, order_index: idx })));
    const changed = updates.filter((u) => {
      const orig = items.find((i) => i.id === u.id);
      return !orig || orig.day_id !== u.day_id || orig.order_index !== u.order_index;
    });
    if (!changed.length) return;
    start(async () => {
      const res = await reorderStops(changed);
      if (!res.ok) {
        toast.error(res.error);
        setByDay(group(days, items));
        return;
      }
      retime(affected);
    });
  };

  /** Days with auto-time on get new times after a change of order; the others keep theirs. */
  const retime = (dayIds: string[]) => {
    const auto = dayIds.filter((id) => days.find((d) => d.id === id)?.auto_time);
    if (auto.length) setRetimeDays((prev) => Array.from(new Set([...prev, ...auto])));
  };

  const addPlace = (place: PanelPlace, dayId: string, index: number | null) => {
    const day = days.find((d) => d.id === dayId);
    start(async () => {
      const res = await addPlaceToDay(place.id, dayId, index);
      if (!res.ok) return void toast.error(res.error);
      showDay(dayId);
      retime([dayId]);
      toast.success(tx("itinerary.unscheduled.added", { place: place.name, day: day?.day_number ?? "", time: res.data.time }), {
        action: { label: tx("common.undo"), onClick: () => void deleteStop(res.data.id).then((u) => (u.ok ? toast.success(tx("itinerary.optimize.undone")) : toast.error(u.error))) },
      });
    });
  };

  const selectedDay = days.find((d) => d.id === selected) ?? null;
  const cityName = useCallback((id: string | null) => cities.find((c) => c.id === id)?.name ?? null, [cities]);
  const dayIdsWithStops = useMemo(() => items.map((i) => i.day_id), [items]);
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const travelFor = useCallback((d: ItineraryDay) => (d.date ? (travel[d.date.slice(0, 10)] ?? null) : null), [travel]);

  // Every day as one list of stops and bookings, numbered the same way in the list and on the map.
  const plans = useMemo(() => {
    const out = new Map<string, PlanEntry[]>();
    for (const d of days) out.set(d.id, planDay({ day: d, stops: (byDay[d.id] ?? []) as PlanStop[], bookings, places: placeById, cityName }));
    return out;
  }, [days, byDay, bookings, placeById, cityName]);

  // The day's city, and on a travel day both.
  const dayCities = useCallback(
    (d: ItineraryDay): PlanCity[] => {
      const t = travelFor(d);
      const ids = t ? [t.fromId, t.toId] : [d.city_id];
      return ids.flatMap((id) => cities.filter((c) => c.id === id));
    },
    [cities, travelFor],
  );
  const contextFor = useCallback(
    (d: ItineraryDay) => ({ date: d.date, cities: dayCities(d), stayPlace: cityStayPlace(places, d.city_id), places: placeById }),
    [dayCities, places, placeById],
  );

  // Airports, stations and hotel addresses are looked up only for the days in view.
  const lookupDays = useMemo(() => days.filter((d) => d.id === selected || (!compact && openDays.has(d.id))), [days, selected, compact, openDays]);
  const queries = useMemo(
    () =>
      lookupDays.flatMap((d) => {
        const ctx = contextFor(d);
        const h = dayHotel(bookings, d.date);
        const hotels = [h.morning, h.night].flatMap((b) => (b ? [stayQuery(b, ctx)] : [])).filter((q) => q !== null);
        return [...geoQueries(plans.get(d.id) ?? [], ctx), ...hotels];
      }),
    [lookupDays, plans, contextFor, bookings],
  );
  const { geocoded } = usePlanGeocode(queries);

  const locations = useMemo(() => {
    const out = new Map<string, Map<string, EntryLocation & { state: PinState }>>();
    for (const d of days) {
      const ctx = { ...contextFor(d), geocoded };
      const m = new Map<string, EntryLocation & { state: PinState }>();
      for (const e of plans.get(d.id) ?? []) {
        const loc = locateEntry(e, ctx);
        const waiting = !loc.pin && geoQueries([e], ctx).some((q) => !geocoded.has(q.key));
        m.set(e.key, { ...loc, state: loc.pin ? "pinned" : waiting ? "pending" : "none" });
      }
      out.set(d.id, m);
    }
    return out;
  }, [days, plans, contextFor, geocoded]);

  // The way between stops, from the hotel slept in and back to tonight's, for the days in view.
  const legsByDay = useMemo(() => {
    const out = new Map<string, { legs: Leg[]; hotel: { start: LatLng | null; end: LatLng | null } }>();
    for (const d of lookupDays) {
      const ctx = { ...contextFor(d), geocoded };
      const h = dayHotel(bookings, d.date);
      const hotel = { start: h.morning ? stayPoint(h.morning, ctx) : null, end: h.night ? stayPoint(h.night, ctx) : null };
      const locs = locations.get(d.id);
      const rows = (plans.get(d.id) ?? []).map((e) => ({ key: e.key, pin: locs?.get(e.key)?.pin ?? null, from: locs?.get(e.key)?.from ?? null, to: locs?.get(e.key)?.to ?? null }));
      out.set(d.id, { legs: dayLegs(rows, hotel), hotel });
    }
    return out;
  }, [lookupDays, contextFor, geocoded, bookings, locations, plans]);
  const allLegs = useMemo(() => [...legsByDay.values()].flatMap((x) => x.legs), [legsByDay]);
  const routes = useDayRoutes(allLegs);

  const timing = useMemo(() => {
    const out = new Map<string, { connectors: Map<string, Connector>; issues: ReturnType<typeof dayIssues>; bar: ReturnType<typeof dayBar>; walkMeters: number }>();
    for (const d of days) {
      const entries = plans.get(d.id) ?? [];
      const connectors = new Map<string, Connector>();
      for (const leg of legsByDay.get(d.id)?.legs ?? []) {
        const stop = entries.find((e) => e.key === leg.toKey)?.stop;
        connectors.set(leg.toKey, connectorFor(leg, routes, stop));
      }
      const walkMeters = [...connectors.values()].reduce((sum, c) => sum + (c.mode === "pedestrian" || c.mode === "walk" ? (c.meters ?? 0) : 0), 0);
      out.set(d.id, { connectors, issues: dayIssues(entries, connectors, d.date), bar: dayBar(entries, connectors, (e) => ITEM_KIND_META[e.kind].color), walkMeters });
    }
    return out;
  }, [days, plans, legsByDay, routes]);

  const minutesFor = useCallback(
    (a: LatLng, b: LatLng) => {
      const km = haversineKm(a, b);
      return routes.get(legKey(a, b, legMode(km)))?.minutes ?? estimateMinutes(km);
    },
    [routes],
  );
  // Auto-time: once a day's new order is drawn, its stops follow one another with the travel time between them.
  useEffect(() => {
    if (!retimeDays.length) return;
    const patches: StopPatch[] = [];
    for (const dayId of retimeDays) {
      const entries = plans.get(dayId) ?? [];
      const locs = locations.get(dayId);
      const stops: OptStop[] = entries.map((e) => {
        const loc = locs?.get(e.key);
        const len = e.start && e.end ? toMinutes(e.end) - toMinutes(e.start) : e.stop ? stopMinutes(e.stop, e.place) : null;
        return { key: e.key, fixed: e.locked || Boolean(e.booking) || Boolean(e.stop?.fixed_time), point: loc?.from ?? loc?.pin ?? null, exit: loc?.to ?? null, start: e.start, minutes: len && len > 0 ? len : null };
      });
      const times = sequentialTimes(stops, minutesFor);
      for (const e of entries) {
        const t = times.get(e.key);
        if (e.stop && t && (t.start !== e.stop.start_time?.slice(0, 5) || t.end !== e.stop.end_time?.slice(0, 5))) patches.push({ id: e.stop.id, start_time: t.start, end_time: t.end });
      }
    }
    const t = setTimeout(() => {
      setRetimeDays([]);
      if (!patches.length) return;
      setByDay((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) next[k] = next[k]!.map((i) => {
          const p = patches.find((x) => x.id === i.id);
          return p ? { ...i, start_time: p.start_time ?? null, end_time: p.end_time ?? null } : i;
        });
        return next;
      });
      void saveStops(patches).then((r) => (r.ok ? toast.success(tx("itinerary.autoTime.updated")) : toast.error(r.error)));
    }, 0);
    return () => clearTimeout(t);
  }, [retimeDays, plans, locations, minutesFor]);

  // Places of the cities in view that are on no day yet.
  const unscheduled = useMemo(() => {
    const used = new Set(Object.values(byDay).flat().map((i) => i.place_id).filter(Boolean));
    const shown = new Set(visibleDays.map((d) => d.city_id).filter(Boolean));
    return places
      .filter((p) => !used.has(p.id) && (activeCity === "all" ? shown.has(p.city_id) || !shown.size : p.city_id === activeCity) && p.category !== "stay" && p.category !== "transport")
      .map((p) => ({ id: p.id, name: p.name, category: p.category, city_id: p.city_id, city_name: p.city_name, must_see: Boolean(p.must_see), visit_minutes: p.visit_minutes ?? null }));
  }, [byDay, places, visibleDays, activeCity]);
  const dayOptions = useMemo(() => visibleDays.map((d) => ({ id: d.id, dayNumber: d.day_number, date: d.date, label: tx("itinerary.day.number", { number: d.day_number }) })), [visibleDays]);

  // Day header info: weather (the forecast within 14 days, else the month's typical), daylight, cost, walking.
  const cityPoints = useMemo(() => cities.flatMap((c) => (c.lat != null && c.lng != null ? [{ lat: c.lat, lng: c.lng }] : [])), [cities]);
  const soonPoints = useMemo(() => {
    const soon = new Set(days.filter((d) => d.date && d.date.slice(0, 10) >= today && (Date.parse(d.date.slice(0, 10)) - Date.parse(today)) / 86_400_000 <= FORECAST_LEAD_DAYS).map((d) => d.city_id));
    return cities.flatMap((c) => (soon.has(c.id) && c.lat != null && c.lng != null ? [{ lat: c.lat, lng: c.lng }] : []));
  }, [days, cities, today]);
  const climate = useClimate(cityPoints);
  const forecasts = useForecasts(soonPoints);
  const dayInfo = useCallback(
    (d: ItineraryDay): DayInfoData => {
      const city = cities.find((c) => c.id === d.city_id);
      const date = d.date?.slice(0, 10) ?? null;
      let weather: DayInfoData["weather"] = null;
      if (city?.lat != null && city.lng != null && date) {
        const key = climateKey(city.lat, city.lng);
        const f = forecasts[key]?.find((x) => x.date === date);
        const m = climate.data[key]?.find((x) => x.month === Number(date.slice(5, 7)));
        if (f) weather = { ...weatherFromCode(f.code), tmax: f.tmax, tmin: f.tmin, typical: false };
        else if (m) weather = { ...weatherFromCode(m.precip > 60 ? 61 : 2), label: tr("itinerary.dayInfo.typicalLabel"), tmax: m.tmax, tmin: m.tmin, typical: true };
      }
      const sun = sunTimes(city?.lat, city?.lng, date, city?.timezone);
      const entries = plans.get(d.id) ?? [];
      const food = foodPerDay(expenses, d.city_id, nightsBetween(city?.arrive_date, city?.depart_date));
      const cost = dayCost(entries.flatMap((e) => (e.stop?.place_id ? [placeById.get(e.stop.place_id)].filter((p) => p !== undefined) : [])), food, baseCurrency, rates);
      const walk = timing.get(d.id)?.walkMeters ?? 0;
      return {
        weather,
        sun: sun ? ("polar" in sun ? (sun.polar === "day" ? tr("itinerary.dayInfo.sunAllDay") : tr("itinerary.dayInfo.noSunrise")) : `${sun.sunrise}–${sun.sunset}`) : null,
        cost: cost
          ? {
              text: `≈ ${formatBase(cost.total, baseCurrency)}`,
              detail: [cost.tickets > 0 ? tr("itinerary.dayInfo.tickets", { amount: formatBase(cost.tickets, baseCurrency) }) : null, cost.food !== null ? tr("itinerary.dayInfo.food", { amount: formatBase(cost.food, baseCurrency) }) : null, cost.missing ? tr("itinerary.dayInfo.withoutRate", { count: cost.missing }) : null].filter(Boolean).join(" · "),
            }
          : null,
        walk: walk >= 100 ? walkLabel(walk) : null,
      };
    },
    [cities, forecasts, climate.data, plans, expenses, placeById, baseCurrency, rates, timing],
  );

  const selectedEntries = useMemo(() => plans.get(selected ?? "") ?? [], [plans, selected]);
  const selectedLocations = locations.get(selected ?? "");
  const markers = useMemo(
    () =>
      selectedEntries.flatMap((e) => {
        const pin = selectedLocations?.get(e.key)?.pin;
        if (!pin) return [];
        return [{ id: e.key, lat: pin.lat, lng: pin.lng, label: `${e.number}. ${e.title}`, number: e.number, color: ITEM_KIND_META[e.kind].color, active: e.key === activeStop }];
      }),
    [selectedEntries, selectedLocations, activeStop],
  );
  const legend = useMemo(() => legendKinds(selectedEntries), [selectedEntries]);
  // The street route when the routing service has answered, else straight lines between the pins.
  const selectedLegs = legsByDay.get(selected ?? "");
  const mapPath = useMemo(() => {
    const legs = selectedLegs?.legs ?? [];
    if (!legs.some((l) => routes.get(l.key)?.path)) return null;
    return legs.flatMap((l) => routes.get(l.key)?.path ?? ([[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]] as [number, number][]));
  }, [selectedLegs, routes]);
  const hotelMarkers = useMemo(() => {
    const h = selectedLegs?.hotel;
    const pts = [h?.start, h?.end].filter((p): p is LatLng => Boolean(p));
    const unique = pts.filter((p, i) => pts.findIndex((q) => haversineKm(p, q) < 0.03) === i && !markers.some((m) => haversineKm(p, m) < 0.03));
    return unique.map((p, i) => ({ id: `hotel-${i}`, lat: p.lat, lng: p.lng, label: tx("itinerary.hotel"), color: ITEM_KIND_META.checkin.color, badge: <Hotel /> }));
  }, [selectedLegs, markers]);
  const selectedCity = cities.find((c) => c.id === selectedDay?.city_id);

  // Stops that match a booking but aren't linked yet get linked, once per visit. Nothing is deleted.
  useEffect(() => {
    if (linkingDone) return;
    const pairs = [...plans.values()].flat().flatMap((e) => (e.stop && e.booking && !e.stop.booking_id ? [{ stopId: e.stop.id, bookingId: e.booking.id }] : []));
    if (!pairs.length) return;
    linkingDone = true;
    void linkStopsToBookings(pairs);
  }, [plans]);

  const patchLocal = (dayId: string, patches: { id: string; patch: Partial<PlanStop> }[]) =>
    setByDay((prev) => ({ ...prev, [dayId]: (prev[dayId] ?? []).map((i) => ({ ...i, ...(patches.find((p) => p.id === i.id)?.patch ?? {}) })).sort((a, b) => a.order_index - b.order_index) }));

  const fixIssue = (dayId: string, issue: Issue, fix: IssueFix) => {
    const entries = plans.get(dayId) ?? [];
    const e = entries.find((x) => x.key === issue.key);
    if (!e?.stop) return;
    if (fix.kind === "move") {
      const shift = e.stop.start_time ? toMinutes(fix.time) - toMinutes(e.stop.start_time) : 0;
      const end = e.stop.end_time ? fromMinutes(toMinutes(e.stop.end_time) + shift) : null;
      patchLocal(dayId, [{ id: e.stop.id, patch: { start_time: fix.time, end_time: end } }]);
      start(async () => {
        const res = await updateStop(e.stop!.id, { start_time: fix.time, end_time: end });
        if (!res.ok) toast.error(res.error);
      });
    } else if (fix.kind === "swap") {
      const p = entries.find((x) => x.key === fix.withKey)?.stop;
      if (!p) return;
      // The two trade places; each keeps its own length.
      const a = { start: p.start_time?.slice(0, 5) ?? null, len: stopMinutes(e.stop) };
      const b = { start: e.stop.start_time?.slice(0, 5) ?? null, len: stopMinutes(p) };
      const eStart = a.start;
      const eEnd = eStart && a.len ? fromMinutes(toMinutes(eStart) + a.len) : null;
      const pStart = eEnd ?? b.start;
      const pEnd = pStart && b.len ? fromMinutes(toMinutes(pStart) + b.len) : null;
      const patches: StopPatch[] = [
        { id: e.stop.id, order_index: p.order_index, start_time: eStart, end_time: eEnd },
        { id: p.id, order_index: e.stop.order_index, start_time: pStart, end_time: pEnd },
      ];
      patchLocal(dayId, patches.map(({ id, ...patch }) => ({ id, patch: patch as Partial<PlanStop> })));
      start(async () => {
        const res = await saveStops(patches);
        if (!res.ok) toast.error(res.error);
      });
    }
  };

  // Optimize order: preview first, apply on demand, undo from the toast.
  const [optimizing, setOptimizing] = useState<{ dayId: string; preview: OptimizePreview; patches: StopPatch[]; undo: StopPatch[] } | null>(null);
  const [applying, startApply] = useTransition();
  const openOptimize = (dayId: string) => {
    const entries = plans.get(dayId) ?? [];
    const locs = locations.get(dayId);
    const stops: OptStop[] = entries.map((e) => {
      const loc = locs?.get(e.key);
      const len = e.start && e.end ? toMinutes(e.end) - toMinutes(e.start) : e.stop ? stopMinutes(e.stop, e.place) : null;
      return { key: e.key, fixed: e.locked || Boolean(e.booking) || Boolean(e.stop?.fixed_time) || !loc?.pin, point: loc?.from ?? loc?.pin ?? null, exit: loc?.to ?? null, start: e.start, minutes: len && len > 0 ? len : null };
    });
    const hotel = legsByDay.get(dayId)?.hotel ?? { start: null, end: null };
    const r = optimizeDay(stops, hotel, minutesFor);
    const byKey = new Map(entries.map((e) => [e.key, e]));
    const stopKeys = r.order.filter((k) => byKey.get(k)?.stop);
    const sortedIndexes = entries.flatMap((e) => (e.stop ? [e.stop.order_index] : [])).sort((a, b) => a - b);
    const patches: StopPatch[] = stopKeys.map((k, i) => {
      const t = r.times.get(k);
      return { id: byKey.get(k)!.stop!.id, order_index: sortedIndexes[i] ?? i, ...(t ? { start_time: t.start, end_time: t.end } : {}) };
    });
    const undo: StopPatch[] = entries.flatMap((e) => (e.stop ? [{ id: e.stop.id, order_index: e.stop.order_index, start_time: e.stop.start_time?.slice(0, 5) ?? null, end_time: e.stop.end_time?.slice(0, 5) ?? null }] : []));
    setOptimizing({
      dayId,
      patches,
      undo,
      preview: {
        before: entries.map((e) => ({ key: e.key, title: e.title, number: e.number })),
        after: r.order.map((k) => ({ key: k, title: byKey.get(k)!.title, time: r.times.get(k)?.start ?? byKey.get(k)!.start })),
        beforeMinutes: r.beforeMinutes,
        afterMinutes: r.afterMinutes,
        changed: r.changed,
      },
    });
  };
  const applyOptimize = () => {
    if (!optimizing) return;
    const { dayId, patches, undo } = optimizing;
    startApply(async () => {
      const res = await saveStops(patches);
      if (!res.ok) return void toast.error(res.error);
      patchLocal(dayId, patches.map(({ id, ...patch }) => ({ id, patch: patch as Partial<PlanStop> })));
      setOptimizing(null);
      toast.success(tx("itinerary.optimize.applied"), {
        action: {
          label: tx("common.undo"),
          onClick: () => {
            patchLocal(dayId, undo.map(({ id, ...patch }) => ({ id, patch: patch as Partial<PlanStop> })));
            void saveStops(undo).then((u) => (u.ok ? toast.success(tx("itinerary.optimize.undone")) : toast.error(u.error)));
          },
        },
      });
    });
  };

  const dayRefs = useMemo(() => days.map((d) => ({ id: d.id, label: tx("itinerary.day.number", { number: d.day_number }), date: d.date })), [days]);

  const moveStop = (itemId: string, toDay: string) => {
    const from = Object.keys(byDay).find((k) => byDay[k]!.some((i) => i.id === itemId));
    if (!from || from === toDay) return;
    const item = byDay[from]!.find((i) => i.id === itemId)!;
    const target = byDay[toDay] ?? [];
    const next = { ...byDay, [from]: byDay[from]!.filter((i) => i.id !== itemId), [toDay]: [...target, { ...item, day_id: toDay }] };
    setByDay(next);
    const updates = [toDay, from].flatMap((d) => next[d]!.map((i, idx) => ({ id: i.id, day_id: d, order_index: idx })));
    const to = days.find((d) => d.id === toDay);
    start(async () => {
      const res = await reorderStops(updates);
      if (!res.ok) {
        toast.error(res.error);
        setByDay(group(days, items));
        return;
      }
      retime([toDay, from]);
      toast.success(tx("itinerary.stop.movedToDay", { number: to?.day_number ?? "" }), {
        action: {
          label: tx("common.undo"),
          onClick: () => {
            void reorderStops(byDay[from]!.map((i, idx) => ({ id: i.id, day_id: from, order_index: idx }))).then((r) => (r.ok ? toast.success(tx("itinerary.optimize.undone")) : toast.error(r.error)));
          },
        },
      });
    });
  };

  // A block moved in the calendar: its new day and times; the day's stops are put back in time order.
  const calendarMove = (entry: PlanEntry, fromDay: string, toDay: string, startTime: string, endTime: string | null) => {
    const stop = entry.stop;
    if (!stop) return;
    const undo: StopPatch[] = [{ id: stop.id, day_id: fromDay, order_index: stop.order_index, start_time: stop.start_time?.slice(0, 5) ?? null, end_time: stop.end_time?.slice(0, 5) ?? null }];
    const moved = { ...stop, day_id: toDay, start_time: startTime, end_time: endTime } as ItineraryItem;
    const target = [...(byDay[toDay] ?? []).filter((i) => i.id !== stop.id), moved].sort((a, b) => (a.start_time ? toMinutes(a.start_time) : 9999) - (b.start_time ? toMinutes(b.start_time) : 9999) || a.order_index - b.order_index);
    const patches: StopPatch[] = target.map((i, idx) => (i.id === stop.id ? { id: i.id, day_id: toDay, order_index: idx, start_time: startTime, end_time: endTime } : { id: i.id, order_index: idx }));
    const next = { ...byDay, [fromDay]: (byDay[fromDay] ?? []).filter((i) => i.id !== stop.id), [toDay]: target.map((i, idx) => ({ ...i, order_index: idx })) };
    setByDay(next);
    start(async () => {
      const res = await saveStops(patches);
      if (!res.ok) {
        toast.error(res.error);
        setByDay(group(days, items));
        return;
      }
      toast.success(`${entry.title} · ${startTime}`, {
        action: { label: tx("common.undo"), onClick: () => void saveStops(undo).then((u) => (u.ok ? toast.success(tx("itinerary.optimize.undone")) : toast.error(u.error))) },
      });
    });
  };

  const toggleAutoTime = (d: ItineraryDay) =>
    start(async () => {
      const res = await updateDay(d.id, { auto_time: !d.auto_time });
      if (!res.ok) return void toast.error(res.error);
      toast.success(d.auto_time ? tx("itinerary.autoTime.turnedOff") : tx("itinerary.autoTime.turnedOn"));
      router.refresh();
    });

  const selectDay = (id: string) => {
    if (id !== selected) {
      setSelected(id);
      setActiveStop(null);
    }
    setFolded(false);
  };

  const onMarkerClick = (id: string) => {
    if (!selected) return;
    setActiveStop(id);
    if (compact) setFolded(false);
    else showDay(selected);
    // A closed day hasn't drawn its stops yet.
    setTimeout(() => document.getElementById(`stop-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };

  const focusStop = (dayId: string, itemId: string) => {
    selectDay(dayId);
    setActiveStop(itemId);
    setFocus((f) => ({ id: itemId, nonce: (f?.nonce ?? 0) + 1 }));
    // Below the wide layout the map sits under the list.
    if (!window.matchMedia("(min-width: 1024px)").matches) document.getElementById("day-map")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleDay = (id: string) => {
    if (!openDays.has(id)) selectDay(id);
    toggle(id);
  };

  const changeCity = (id: string) => {
    setCityFilter(id);
    setUrlParam("city", id === "all" ? null : id);
    const shown = id === "all" ? days : days.filter((d) => d.city_id === id);
    if (!shown.some((d) => d.id === selected)) {
      setSelected(shown[0]?.id ?? null);
      setActiveStop(null);
    }
  };

  const goToDay = (id: string) => {
    const day = days.find((d) => d.id === id);
    if (!day) return;
    if (activeCity !== "all" && day.city_id !== activeCity) changeCity("all");
    selectDay(id);
    showDay(id);
    setTimeout(() => document.getElementById(`day-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  if (!countries.length) {
    return (
      <PageTransition>
        <PageHeader eyebrow={tx("nav.groupPlan")} title={tx("common.itinerary")} />
        <EmptyState icon={Flag} title={tx("itinerary.emptyTitle")} description={tx("itinerary.emptyDescription")} action={<Button onClick={() => ws.openQuickAdd("country")}><Plus /> {tx("common.addCountries")}</Button>} />
      </PageTransition>
    );
  }

  const cityPlaces = (d: ItineraryDay) => {
    const t = travelFor(d);
    const ids = new Set(t && d.both_cities ? [t.fromId, t.toId] : [d.city_id]);
    return places.filter((p) => ids.has(p.city_id));
  };
  const connectorNodes = (dayId: string) => {
    const t = timing.get(dayId);
    if (!t) return undefined;
    const out = new Map<string, React.ReactNode>();
    for (const [key, c] of t.connectors) {
      const stop = plans.get(dayId)?.find((e) => e.key === key)?.stop ?? null;
      out.set(key, <ConnectorLine connector={c} stopId={stop?.id ?? null} onLocal={(patch) => stop && patchLocal(dayId, [{ id: stop.id, patch }])} />);
    }
    return out;
  };
  const issueNodes = (dayId: string) => {
    const t = timing.get(dayId);
    if (!t) return undefined;
    const out = new Map<string, React.ReactNode>();
    for (const [key, list] of t.issues.byKey) out.set(key, <IssueList issues={list} onFix={(i, f) => fixIssue(dayId, i, f)} />);
    return out;
  };
  const nearOf = (d: ItineraryDay) => {
    const c = cities.find((x) => x.id === d.city_id);
    return c?.lat != null && c.lng != null ? { lat: c.lat, lng: c.lng } : null;
  };

  return (
    <PageTransition>
      <PageHeader
        eyebrow={tx("nav.groupPlan")}
        title={tx("common.itinerary")}
        description={country ? `${country.flag} ${country.name} · ${fmtRange(country.arrive_date, country.depart_date)} · ${tr("units.itineraryDays", { count: visibleDays.length })}` : undefined}
        actions={
          <>
            <CountryPicker countries={countries} value={country?.id ?? null} showTripName={showTripName} onChange={(id) => router.push(embedded ? `/trips/${embedded.tripId}?tab=itinerary&country=${id}` : `/itinerary?country=${id}`)} />
            {country && days.length > 0 && (
              <Button variant="secondary" size="icon" asChild>
                <Link href={`/itinerary/print?country=${country.id}${activeCity !== "all" ? `&city=${activeCity}&scope=city` : ""}`} aria-label={tx("itinerary.printOrPdf")} title={tx("itinerary.printOrPdf")}>
                  <Printer />
                </Link>
              </Button>
            )}
            {country && days.length > 0 && <GenerateDaysButton country={country} days={days} dayIdsWithStops={dayIdsWithStops} variant="secondary" />}
          </>
        }
      />
      {country && !days.length ? (
        <EmptyState
          icon={CalendarDays}
          title={tx("itinerary.planCountry", { country: country.name })}
          description={country.arrive_date && country.depart_date ? tx("itinerary.generateHint", { from: fmtDate(country.arrive_date), to: fmtDate(country.depart_date) }) : tx("itinerary.noDatesHint")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <GenerateDaysButton country={country} />
              {!country.arrive_date && (
                <Button variant="secondary" asChild>
                  <Link href={`/countries/${country.id}?edit=1`}>{tx("common.setDates")}</Link>
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <>
          {days.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <JumpToDay days={days} cityName={cityName} selected={selected} onJump={goToDay} />
              {cities.length > 0 && (
                <NativeSelect value={activeCity} onChange={(e) => changeCity(e.target.value)} aria-label={tx("common.city")} className="w-44">
                  <option value="all">{tx("common.allCities")}</option>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
              <Segmented
                className="ms-auto"
                value={view}
                onChange={setView}
                options={[
                  { value: "detailed", label: tx("itinerary.detailed"), icon: <Rows3 /> },
                  { value: "compact", label: tx("itinerary.compact"), icon: <List /> },
                  { value: "calendar", label: tx("itinerary.calendar"), icon: <CalendarRange /> },
                ]}
              />
            </div>
          )}
        {calendar ? (
          <CalendarView
            days={visibleDays}
            plans={plans}
            connectors={(id) => timing.get(id)?.connectors}
            dayLabel={(d) => travelFor(d)?.label ?? cityName(d.city_id)}
            selected={selected}
            onSelect={selectDay}
            onMove={calendarMove}
            renderEditor={(entry, close) => {
              const d = days.find((x) => x.id === entry.stop?.day_id);
              if (!entry.stop || !d) return null;
              return <StopForm stop={entry.stop} places={cityPlaces(d)} near={nearOf(d)} cityName={cityName(d.city_id)} onDone={close} onLocal={(patch) => patchLocal(d.id, [{ id: entry.stop!.id, patch }])} />;
            }}
          />
        ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <DndContext id="itinerary-dnd" sensors={sensors} measuring={MEASURING} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
            {visibleDays.length ? (
              <ol className={`relative flex min-w-0 flex-col self-start before:absolute before:bottom-6 before:start-5 before:top-6 before:w-0.5 before:rounded-full before:bg-border sm:before:left-[22px] lg:col-span-7 ${compact ? "gap-2" : "gap-3"}`}>
                {visibleDays.map((d) => {
                  const expanded = compact ? selected === d.id && !folded : openDays.has(d.id);
                  return (
                    <li key={d.id}>
                      {compact && !expanded ? (
                        <CompactDayRow day={d} travel={travelFor(d)} cityName={cityName(d.city_id)} stops={plans.get(d.id)?.length ?? 0} selected={selected === d.id} onSelect={() => selectDay(d.id)} extra={<><DayInfo info={dayInfo(d)} iconsOnly className="hidden md:flex" /><IssuesChip count={timing.get(d.id)?.issues.count ?? 0} className="hidden sm:inline-flex" /></>} />
                      ) : (
                        <DayCard
                          day={d}
                          entries={plans.get(d.id) ?? []}
                          cities={cities}
                          places={cityPlaces(d)}
                          near={nearOf(d)}
                          pinState={(key) => locations.get(d.id)?.get(key)?.state ?? "none"}
                          otherDays={dayRefs.filter((x) => x.id !== d.id)}
                          allDays={days}
                          bigTimeShift={shiftDayIds.includes(d.id)}
                          travel={travelFor(d)}
                          selected={selected === d.id}
                          open={expanded}
                          highlightedStop={activeStop}
                          onSelect={() => selectDay(d.id)}
                          onToggle={compact ? () => setFolded(true) : () => toggleDay(d.id)}
                          onFocusStop={(key) => focusStop(d.id, key)}
                          onMoveStop={moveStop}
                          chips={
                            <>
                              <IssuesChip count={timing.get(d.id)?.issues.count ?? 0} />
                              {d.date ? <HolidayChip names={dayEvents[d.date]?.holidays ?? []} /> : null}
                            </>
                          }
                          headerExtra={
                            <>
                              <DayInfo info={dayInfo(d)} />
                              {d.date && country ? <EventsTodayLink tripId={country.trip_id} date={d.date} count={dayEvents[d.date]?.count ?? 0} /> : null}
                              {!compact && timing.get(d.id) && <DayBar bar={timing.get(d.id)!.bar} />}
                              {timing.get(d.id)?.issues.overloaded && <OverloadNote minutes={timing.get(d.id)!.issues.overloaded!.minutes} />}
                            </>
                          }
                          connectors={connectorNodes(d.id)}
                          issues={issueNodes(d.id)}
                          menuExtra={
                            <>
                              <DropdownMenuItem onSelect={() => openOptimize(d.id)} disabled={(plans.get(d.id)?.length ?? 0) < 2}>
                                <ArrowUpDown /> {tx("itinerary.optimize.menu")}
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => toggleAutoTime(d)} aria-checked={Boolean(d.auto_time)} role="menuitemcheckbox">
                                <CalendarClock /> {d.auto_time ? tx("itinerary.autoTime.on") : tx("itinerary.autoTime.off")}
                              </DropdownMenuItem>
                            </>
                          }
                          onLocalChange={(itemId, patch) =>
                            setByDay((prev) => ({ ...prev, [d.id]: (prev[d.id] ?? []).map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }))
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="min-w-0 lg:col-span-7">
                <EmptyState
                  compact
                  icon={CalendarDays}
                  title={tx("itinerary.noDaysInCity", { city: cities.find((c) => c.id === activeCity)?.name ?? "" })}
                  description={tx("itinerary.noDaysInCityHint")}
                  action={<Button variant="secondary" onClick={() => changeCity("all")}>{tx("itinerary.showAllDays")}</Button>}
                />
              </div>
            )}
            <DragOverlay>
              {activeItem ? (
                <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-sm font-medium shadow-lift ring-1 ring-accent/40">
                  <GripVertical className="size-4 text-muted" /> {activeItem.title}
                </div>
              ) : activePlace ? (
                <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-sm font-medium shadow-lift ring-1 ring-accent/40">
                  <GripVertical className="size-4 text-muted" /> {activePlace.name}
                </div>
              ) : null}
            </DragOverlay>
          <aside className="min-w-0 lg:col-span-5">
            {/* Pinned beside the days on wide screens, so the map stays in view as the list scrolls. */}
            <div className="lg:sticky lg:top-20">
            <Segmented
              className="mb-3"
              value={panel}
              onChange={setPanel}
              options={[
                { value: "map", label: tx("itinerary.panel.map"), icon: <MapPinned /> },
                { value: "unscheduled", label: tx("itinerary.panel.unscheduled", { count: unscheduled.length }), icon: <List /> },
              ]}
            />
            {panel === "unscheduled" ? (
              <div className="card overflow-hidden">
                <UnscheduledPanel places={unscheduled} days={dayOptions} onAdd={(p, dayId) => addPlace(p, dayId, null)} showCity={activeCity === "all"} />
              </div>
            ) : (
            <div id="day-map" className="card scroll-mt-20 overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <p className="eyebrow truncate">
                    {tx("itinerary.dayMap")}
                    {selectedDay ? ` · ${[selectedDay.date ? fmtDate(selectedDay.date, "EEE dd MMM") : null, travelFor(selectedDay)?.label ?? selectedCity?.name].filter(Boolean).join(" · ")}` : ""}
                  </p>
                  <p className="truncate font-display text-lg font-semibold">
                    {selectedDay ? `${tr("itinerary.day.number", { number: selectedDay.day_number })}${selectedDay.title ? ` · ${selectedDay.title}` : ""}` : tx("itinerary.selectDay")}
                  </p>
                  {selectedDay && (
                    <p className="text-xs tabular-nums text-muted" data-testid="map-count">
                      {tr("itinerary.mapCount", { stops: selectedEntries.length, mapped: markers.length })}
                    </p>
                  )}
                </div>
                <MapPinned className="size-5 shrink-0 text-accent" />
              </div>
              <MapView
                className="h-[320px] lg:h-[calc(100dvh-14rem)] lg:max-h-[760px]"
                markers={[...markers, ...hotelMarkers]}
                polyline
                path={mapPath}
                hidePoi
                onMarkerClick={onMarkerClick}
                focus={focus}
                fitKey={`${selected}-${markers.map((m) => m.id).join(",")}`}
                emptyLabel={selectedCity ? tx("itinerary.linkStopsCity", { city: selectedCity.name }) : tx("itinerary.linkStops")}
              />
              {legend.length > 0 && (
                <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border px-4 py-2.5 text-xs text-muted" aria-label={tx("itinerary.mapLegend")}>
                  {legend.map((l) => (
                    <li key={l.kind} className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full" style={{ background: l.color }} aria-hidden />
                      {l.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            )}
            </div>
          </aside>
          </DndContext>
        </div>
        )}
        </>
      )}
      <OptimizeDialog preview={optimizing?.preview ?? null} onClose={() => setOptimizing(null)} onApply={applyOptimize} pending={applying} />
    </PageTransition>
  );
}
