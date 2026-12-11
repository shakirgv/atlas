"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, GripVertical } from "lucide-react";
import { toast } from "sonner";
import { reorderCountries } from "@/actions/countries";
import { VerdictChip } from "@/components/climate/verdict-chip";
import { GeoStatusChip } from "@/components/common/status-chip";
import { useClimate } from "@/hooks/use-climate";
import { verdictReason, worstVerdict, type ClimateStop } from "@/lib/climate";
import { fmtRange } from "@/lib/dates";
import type { CountryStop, RouteView } from "@/lib/route-view";
import { cn } from "@/lib/utils";
import { CityLegs, LegRow, ReturnLeg } from "./route-legs";

/** The climate lookup takes this many places at once. */
const CLIMATE_LIMIT = 40;

function Row({
  stop,
  index,
  tripId,
  climate,
  open,
  onToggle,
  flash,
}: {
  stop: CountryStop;
  index: number;
  tripId: string;
  climate: ReturnType<typeof worstVerdict>;
  open: boolean;
  onToggle: () => void;
  flash: boolean;
}) {
  const t = useTranslations();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const cities = `route-cities-${stop.id}`;
  return (
    <li ref={setNodeRef} id={`route-${stop.id}`} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative flex flex-col", isDragging && "z-10")}>
      {stop.leg && <LegRow leg={stop.leg} tripId={tripId} className="pl-[52px]" />}
      <div className={cn("flex items-center gap-2 rounded-xl bg-surface px-1.5 py-1.5 ring-1 ring-border transition-shadow", (isDragging || flash) && "shadow-lift ring-2 ring-accent/50")}>
        <button type="button" className="grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted hover:bg-ink/5 active:cursor-grabbing" aria-label={t("trips.route.reorderNamed", { name: stop.name })} {...attributes} {...listeners}>
          <GripVertical className="size-4" />
        </button>
        <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-bg">{index + 1}</span>
        <Link href={`/countries/${stop.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1">
          <span className="text-2xl leading-none">{stop.flag}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium">{stop.name}</span>
            <span className="truncate text-xs text-muted">
              {fmtRange(stop.arrive, stop.depart)}
              {stop.days ? ` · ${tr("units.days", { count: stop.days })}` : ""}
            </span>
          </span>
          {climate && <VerdictChip verdict={climate.verdict} size="sm" title={`${climate.stop.name}. ${verdictReason(climate.month)}`} />}
          <GeoStatusChip status={stop.display} size="sm" className="max-sm:hidden" />
        </Link>
        {stop.cities.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={cities}
            aria-label={open ? tr("trips.route.hideCities", { name: stop.name }) : tr("trips.route.showCities", { name: stop.name })}
            onClick={onToggle}
            className="flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-muted hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5"
          >
            <span className="num">{stop.cities.length}</span>
            <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90")} />
          </button>
        )}
      </div>
      {open && stop.cities.length > 0 && <CityLegs id={cities} cities={stop.cities} tripId={tripId} />}
    </li>
  );
}

/** The route of a trip with a handful of countries: drag to reorder, open a country for its cities. */
export function RouteList({ route, tripId, climateStops = {}, focus }: { route: RouteView; tripId: string; climateStops?: Record<string, ClimateStop[]>; focus: { id: string; n: number } | null }) {
  const [items, setItems] = useState(route.stops);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [flash, setFlash] = useState<string | null>(null);
  const places = useMemo(() => Object.values(climateStops).flat().slice(0, CLIMATE_LIMIT), [climateStops]);
  const { data: climate } = useClimate(places);
  const [, start] = useTransition();
  useEffect(() => {
    const t = setTimeout(() => setItems(route.stops), 0);
    return () => clearTimeout(t);
  }, [route.stops]);
  useEffect(() => {
    if (!focus) return;
    document.getElementById(`route-${focus.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const on = setTimeout(() => setFlash(focus.id), 0);
    const off = setTimeout(() => setFlash(null), 1600);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [focus]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    const next = arrayMove(items, from, to);
    setItems(next);
    start(async () => {
      const res = await reorderCountries(next.map((i) => i.id));
      if (!res.ok) {
        toast.error(res.error);
        setItems(route.stops);
      }
    });
  };
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <>
      <DndContext id="route-dnd" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col">
            {items.map((s, i) => (
              <Row key={s.id} stop={s} index={i} tripId={tripId} climate={worstVerdict(climateStops[s.id] ?? [], climate)} open={open.has(s.id)} onToggle={() => toggle(s.id)} flash={flash === s.id} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {route.back && <ReturnLeg leg={route.back} tripId={tripId} className="mt-3" />}
    </>
  );
}
