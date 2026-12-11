"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { fmtList } from "@/lib/format";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import { CalendarClock, ChevronDown, ChevronUp, GripVertical, Search } from "lucide-react";
import { filterPlaces, placeCategories, placesPreview } from "@/lib/city-pages";
import type { DayOption } from "@/lib/city-page";
import type { PlaceVM } from "@/lib/data";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { findDuplicatePlaces, type PlaceLinks } from "@/lib/place-duplicates";
import { PLACE_STATUS_META } from "@/lib/status";
import { PLACE_STATUSES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { DuplicateReview } from "@/components/places/duplicate-review";
import { PlaceRow } from "@/components/places/place-row";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { AddToDayMenu } from "./add-to-day";

/** The small "Day 2" badge of a scheduled place. */
function DayBadge({ days }: { days: number[] }) {
  const t = useTranslations();
  return (
    <span className="num inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-ink" title={tr("cities.places.plannedOnDay", { days: days.length, list: fmtList(days.map(String)) })}>
      <CalendarClock className="size-3 text-accent" /> {t("places.bulk.day")} {days.join(", ")}
    </span>
  );
}

/** One place with its drag handle (desktop), its day badge and the "Add to day" menu (every screen). */
function CityPlaceRow({ place, flagged, onDay, days, onAdd }: { place: PlaceVM; flagged: boolean; onDay: number[]; days: DayOption[]; onAdd: (place: PlaceVM, dayId: string) => void }) {
  const t = useTranslations();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: place.id, data: { place } });
  return (
    <div ref={setNodeRef} className={cn("flex items-center gap-1", isDragging && "opacity-40")} data-testid="city-place-row" data-place-id={place.id}>
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={t("cities.places.dragPlace", { name: place.name })}
        title={t("cities.places.dragTitle")}
        className="hidden size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted hover:bg-ink/5 active:cursor-grabbing lg:grid"
      >
        <GripVertical className="size-4" />
      </button>
      <div className="min-w-0 flex-1">
        <PlaceRow place={place} flagged={flagged} />
      </div>
      {onDay.length > 0 && <DayBadge days={onDay} />}
      <AddToDayMenu days={days} onPick={(dayId) => onAdd(place, dayId)} />
    </div>
  );
}

/**
 * A city's places. Those on no itinerary day come first as "Unscheduled", and can be dragged onto a day
 * in Days here (desktop) or added with the menu. A long list starts as a preview and opens into a panel
 * that scrolls by itself, under the search and filters.
 */
export function CityPlaces({ places, links, dayOf, days, onSchedule }: { places: PlaceVM[]; links: Record<string, PlaceLinks>; dayOf: Record<string, number[]>; days: DayOption[]; onSchedule: (place: PlaceVM, dayId: string) => void }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("all");
  const [status, setStatus] = useState("all");
  const [expanded, setExpanded] = useState(false);
  const listRoot = useRef<HTMLDivElement>(null);
  const duplicates = useMemo(() => findDuplicatePlaces(places), [places]);
  const flagged = useMemo(() => new Set(duplicates.flat().map((p) => p.id)), [duplicates]);
  const categories = useMemo(() => placeCategories(places), [places]);
  // A merge can take away the last place in the picked category.
  const category = categories.some((c) => c === picked) ? picked : "all";
  const filtered = filterPlaces(places, { query, category, status });
  // Unscheduled first; each group keeps the order the places were saved in.
  const visible = useMemo(() => [...filtered.filter((p) => !dayOf[p.id]?.length), ...filtered.filter((p) => dayOf[p.id]?.length)], [filtered, dayOf]);
  const { long, rows } = placesPreview(visible, expanded);
  const unscheduled = rows.filter((p) => !dayOf[p.id]?.length);
  const scheduled = rows.filter((p) => dayOf[p.id]?.length);
  const unscheduledTotal = visible.filter((p) => !dayOf[p.id]?.length).length;
  const row = (p: PlaceVM) => <CityPlaceRow key={p.id} place={p} flagged={flagged.has(p.id)} onDay={dayOf[p.id] ?? []} days={days} onAdd={onSchedule} />;

  // The button that opens the panel sits below the list, so the page may be scrolled past the filters by then. 64px is the top bar.
  useEffect(() => {
    const box = listRoot.current;
    if (!expanded || !box) return;
    const { top, bottom } = box.getBoundingClientRect();
    if (top < 64 || bottom > window.innerHeight) box.scrollIntoView({ block: "start" });
  }, [expanded]);

  return (
    <div className="flex flex-col gap-4">
      <DuplicateReview places={places} duplicates={duplicates} links={links} />
      <div ref={listRoot} className="flex scroll-mt-20 flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("common.searchByName")} className="ps-9" aria-label={t("cities.places.searchByName")} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <NativeSelect value={category} onChange={(e) => setPicked(e.target.value)} aria-label={t("places.table.category")} className="sm:w-40">
              <option value="all">{t("cities.places.anyCategory")}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {PLACE_CATEGORY_META[c].label}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("cities.editDialog.status")} className="sm:w-36">
              <option value="all">{t("cities.places.anyStatus")}</option>
              {PLACE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PLACE_STATUS_META[s].label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        {rows.length ? (
          <div id="city-places" data-testid="city-places" className={cn("card flex flex-col gap-2 p-2", long && expanded && "max-h-[min(60vh,36rem)] overflow-y-auto overscroll-contain")}>
            {unscheduled.length > 0 && (
              <div role="group" aria-label={t("cities.cityPlaces.unscheduledPlaces")} data-testid="unscheduled-places">
                <h3 className="num px-2 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("cities.places.unscheduled", { count: unscheduledTotal })}</h3>
                <div className="flex flex-col">{unscheduled.map(row)}</div>
              </div>
            )}
            {scheduled.length > 0 && (
              <div role="group" aria-label={t("cities.cityPlaces.scheduledPlaces")}>
                {unscheduled.length > 0 && <h3 className="num px-2 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted">{tr("cities.places.scheduledCount", { count: visible.length - unscheduledTotal })}</h3>}
                <div className="flex flex-col">{scheduled.map(row)}</div>
              </div>
            )}
          </div>
        ) : (
          <EmptyState compact icon={Search} title={t("common.noMatches")} description={t("cities.places.noMatchHint")} />
        )}
        {long && (
          <div className="flex items-center justify-between gap-3">
            <span className="num text-xs text-muted">{expanded ? tr("units.places", { count: visible.length }) : t("cities.places.showing", { shown: rows.length, total: visible.length })}</span>
            <Button size="sm" variant="secondary" aria-expanded={expanded} aria-controls="city-places" onClick={() => setExpanded((e) => !e)}>
              {expanded ? <ChevronUp /> : <ChevronDown />} {expanded ? t("cities.places.collapse") : t("cities.places.showAll")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
