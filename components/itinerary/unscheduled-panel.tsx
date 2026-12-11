"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import { GripVertical, Search, Star } from "lucide-react";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_CATEGORIES, type PlaceCategory } from "@/lib/types";
import type { DayOption } from "@/lib/city-page";
import { formatDuration, defaultVisitMinutes } from "@/lib/place-visit";
import { cn } from "@/lib/utils";
import { Input, NativeSelect } from "@/components/ui/input";
import { AddToDayMenu } from "@/components/cities/add-to-day";
import { compareText } from "@/lib/format";

export type PanelPlace = { id: string; name: string; category: string; city_id: string; city_name?: string; must_see?: boolean; visit_minutes?: number | null };

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function PlaceItem({ place, days, onAdd, showCity }: { place: PanelPlace; days: DayOption[]; onAdd: (dayId: string) => void; showCity: boolean }) {
  const t = useTranslations();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `place:${place.id}`, data: { type: "place", place } });
  const meta = PLACE_CATEGORY_META[place.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
  const minutes = place.visit_minutes ?? defaultVisitMinutes(place.category);
  return (
    <li ref={setNodeRef} className={cn("group flex items-center gap-2 rounded-xl bg-surface px-1.5 py-1.5 ring-1 ring-transparent hover:ring-border", isDragging && "opacity-40")}>
      <button type="button" className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted hover:bg-ink/5 active:cursor-grabbing" aria-label={t("itinerary.unscheduled.dragLabel", { name: place.name })} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <meta.icon className="size-4 shrink-0" style={{ color: meta.color }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm font-medium leading-snug">
          <span className="min-w-0 truncate">{place.name}</span>
          {place.must_see && <Star className="size-3.5 shrink-0 fill-planned text-planned" aria-label={t("itinerary.unscheduled.mustSee")} />}
        </span>
        <span className="block truncate text-xs text-muted">{[meta.label, minutes ? formatDuration(minutes) : null, showCity ? place.city_name : null].filter(Boolean).join(" · ")}</span>
      </span>
      <AddToDayMenu days={days} onPick={onAdd} className="max-md:size-9" />
    </li>
  );
}

/**
 * The places of the city (or of every city) that are on no day yet. Drag one onto a day, or onto a stop to put it
 * there, or use "Add to day".
 */
export function UnscheduledPanel({ places, days, onAdd, showCity }: { places: PanelPlace[]; days: DayOption[]; onAdd: (place: PanelPlace, dayId: string) => void; showCity: boolean }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PlaceCategory | "all">("all");
  const used = useMemo(() => PLACE_CATEGORIES.filter((c) => places.some((p) => p.category === c)), [places]);
  const list = useMemo(() => {
    const q = fold(query.trim());
    return places
      .filter((p) => (category === "all" || p.category === category) && (!q || fold(p.name).includes(q)))
      .sort((a, b) => Number(Boolean(b.must_see)) - Number(Boolean(a.must_see)) || compareText(a.name, b.name));
  }, [places, query, category]);

  return (
    <div className="flex h-[320px] flex-col lg:h-[calc(100dvh-10rem)] lg:max-h-[760px]">
      <div className="flex gap-2 border-b border-border p-3">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("itinerary.unscheduled.search")} aria-label={t("itinerary.unscheduled.searchLabel")} className="ps-9" />
        </div>
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as PlaceCategory | "all")} aria-label={t("common.category")} className="w-36">
          <option value="all">{t("itinerary.unscheduled.allTypes")}</option>
          {used.map((c) => (
            <option key={c} value={c}>
              {PLACE_CATEGORY_META[c].label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2" data-testid="unscheduled-list">
        {list.map((p) => (
          <PlaceItem key={p.id} place={p} days={days} onAdd={(dayId) => onAdd(p, dayId)} showCity={showCity} />
        ))}
        {!list.length && <li className="px-3 py-8 text-center text-sm text-muted">{places.length ? t("itinerary.placePicker.noMatch") : t("itinerary.unscheduled.allScheduled")}</li>}
      </ul>
      <p className="border-t border-border px-4 py-2 text-xs text-muted">{t("itinerary.unscheduled.hint")}</p>
    </div>
  );
}
