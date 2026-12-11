"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { ArrowRight, Building2, Camera, Check, List, Map as MapIcon, MapPin, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteCity, saveCityNotes, setCityStatus } from "@/actions/cities";
import { countryTabHref } from "@/lib/country-tabs";
import { usePageTitle } from "@/hooks/use-page-title";
import { useViewParam } from "@/hooks/use-open-sections";
import { fmtRange, todayIso } from "@/lib/dates";
import type { CityVM, MemoryVM, PlaceVM } from "@/lib/data";
import type { PlaceLinks } from "@/lib/place-duplicates";
import { cityKey } from "@/lib/memory-filters";
import type { Booking, ItineraryDay, ItineraryItem } from "@/lib/types";
import { pluralize } from "@/lib/plural";
import { daysNightsText, type TravelDay } from "@/lib/stay";
import { dayOptions, localTimeLine, nextStop, placeDays, stayDayRows, type CityBudget } from "@/lib/city-page";
import type { CityLeg } from "@/lib/city-legs";
import type { CityInfo, TransferNote } from "@/lib/city-info";
import type { PhotoPin } from "@/lib/photo-pins";
import { CityClimateCard } from "@/components/climate/climate-card";
import { CoverActions } from "@/components/cover/cover-actions";
import { EmptyState } from "@/components/common/empty-state";
import { Hero, HeroButton } from "@/components/common/hero";
import { PageTransition } from "@/components/common/motion";
import { NotesEditor } from "@/components/common/notes-editor";
import { SectionTitle } from "@/components/common/page-header";
import { GeoStatusChip } from "@/components/common/status-chip";
import { CountryPhraseList } from "@/components/language/country-phrases";
import { MemoryMini } from "@/components/memories/memory-mini";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Segmented } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import { CityBudgetCard } from "./city-budget-card";
import { CityDaysCard } from "./city-days-card";
import { CityEditDialog, type CityEditContext } from "./city-edit-dialog";
import { CityLegsCard } from "./city-legs-card";
import { CityLocalInfo } from "./city-local-info";
import { CityMap, type MapAnchor } from "./city-map";
import { CityPlaces } from "./city-places";
import { CityStayCard } from "./city-stay-card";
import { useSchedulePlace } from "./use-schedule-place";

const VIEWS = ["list", "map"] as const;

export function CityDetail({
  city,
  pins,
  stay,
  attribution,
  places,
  countryDays,
  items,
  memories,
  placeLinks,
  previousStop,
  isFirstStop,
  tripId,
  tripStatus,
  travel,
  stays,
  bookings,
  arrival,
  departure,
  budget,
  baseCurrency,
  fx,
  localInfo,
  transfers,
  home,
  editContext,
  events,
  inspiration,
  food,
}: {
  city: CityVM;
  pins: PhotoPin[];
  stay: { arrive: string | null; depart: string | null };
  attribution: string | null;
  places: PlaceVM[];
  /** Every itinerary day of the country: a travel day belongs to one of its two cities. */
  countryDays: ItineraryDay[];
  items: ItineraryItem[];
  memories: MemoryVM[];
  placeLinks: Record<string, PlaceLinks>;
  previousStop: string | null;
  isFirstStop: boolean;
  tripId: string;
  tripStatus: string;
  travel: TravelDay[];
  stays: Booking[];
  bookings: Booking[];
  arrival: CityLeg | null;
  departure: CityLeg | null;
  budget: CityBudget;
  baseCurrency: string;
  fx: { rate: number; code: string } | null;
  localInfo: CityInfo;
  transfers: TransferNote[];
  /** The city's Events list (holidays, Ticketmaster, AI-found and my own). */
  events?: React.ReactNode;
  /** "Inspiration (N)": saved links and notes for this city. */
  inspiration?: React.ReactNode;
  /** The Food log's "To try here", rendered on the server during a trip. */
  food?: React.ReactNode;
  home: { tz: string; name: string };
  editContext: CityEditContext;
}) {
  usePageTitle(city.name);
  const ws = useWorkspace();
  const router = useRouter();
  const confirm = useConfirm();
  const [view, setView] = useViewParam(VIEWS);
  const [editOpen, setEditOpen] = useState(false);
  const [, start] = useTransition();
  const [dragging, setDragging] = useState<PlaceVM | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // After mount, so the server and the first client render agree; then once a minute.
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, []);

  const rows = useMemo(() => stayDayRows(city, countryDays, items, new Map(travel.map((t) => [t.date, t]))), [city, countryDays, items, travel]);
  const days = useMemo(() => dayOptions(rows), [rows]);
  const dayOf = useMemo(() => Object.fromEntries(placeDays(items, countryDays)), [items, countryDays]);
  const next = useMemo(() => {
    const n = nextStop(rows, items, tripStatus, todayIso());
    return n ? { ...n, label: `${n.time ? `${n.time} · ` : ""}${n.title} (Day ${n.dayNumber})` } : null;
  }, [rows, items, tripStatus]);
  const { schedule } = useSchedulePlace(items, days);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const place = e.active.data.current?.place as PlaceVM | undefined;
    const dayId = e.over?.data.current?.dayId as string | undefined;
    if (place && dayId) schedule(place, dayId);
  };
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.place as PlaceVM | undefined) ?? null);

  const dateText = fmtRange(city.arrive_date, city.depart_date);
  const stayText = daysNightsText(city.arrive_date, city.depart_date);
  const localTime = now ? localTimeLine(city.timezone, home.tz, home.name, now) : null;
  const onMap = view === "map";
  // A city with photos but no places still has a map to show.
  const hasMap = (city.lat != null && city.lng != null) || places.some((p) => p.lat != null) || pins.length > 0;
  const mapNode = (
    <CityMap
      city={{ name: city.name, lat: city.lat, lng: city.lng, country_code: city.country_code }}
      places={places}
      pins={pins}
      dayOf={dayOf}
      days={days}
      hotel={stays[0] ? { label: stays[0].title, query: [stays[0].title, stays[0].to_label ?? city.name].join(", ") } : null}
      arrival={arrival && arrival.to !== city.name ? { label: arrival.to, query: `${arrival.to}, ${city.name}`, mode: arrival.mode } : null}
      departure={departure && departure.from !== city.name ? { label: departure.from, query: `${departure.from}, ${city.name}`, mode: departure.mode } satisfies MapAnchor : null}
      onSchedule={(p, dayId) => schedule(p, dayId)}
    />
  );

  const onDelete = async () => {
    if (!(await confirm({ title: `Delete ${city.name}?`, description: "Its places are deleted too. Days keep their stops but lose the city.", confirmLabel: "Delete city" }))) return;
    start(async () => {
      const res = await deleteCity(city.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${city.name} deleted`);
      router.push(countryTabHref(city.trip_country_id, "cities"));
    });
  };
  const markVisited = () =>
    start(async () => {
      const res = await setCityStatus(city.id, "visited");
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${city.name} marked as visited`);
      router.refresh();
    });

  const memoriesSection = (
    <section aria-labelledby="mem-title">
      <SectionTitle
        action={
          memories.length ? (
            <Button size="sm" variant="secondary" onClick={() => ws.openQuickAdd({ kind: "memory", cityId: city.id })}>
              <Plus /> New memory
            </Button>
          ) : null
        }
      >
        <span id="mem-title" className="flex items-center gap-2">
          <Camera className="size-5 text-accent" /> Memories
        </span>
      </SectionTitle>
      {memories.length ? (
        <div className="grid gap-3">
          {memories.slice(0, 4).map((m) => (
            <MemoryMini key={m.id} m={m} />
          ))}
          {memories.length > 4 && (
            <Link href={`/memories?city=${encodeURIComponent(cityKey(city.country_code, city.name))}`} className="flex items-center gap-1 text-sm font-medium text-accent">
              All {pluralize(memories.length, "memory", "memories")} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      ) : (
        <EmptyState compact icon={Camera} title="No memories here yet" action={<Button size="sm" variant="secondary" onClick={() => ws.openQuickAdd({ kind: "memory", cityId: city.id })}>Write one</Button>} />
      )}
    </section>
  );

  const placesSection = (
    <section className="min-w-0 max-lg:order-3" aria-labelledby="places-title">
      <SectionTitle
        action={
          <div className="flex items-center gap-2">
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: "list", label: "List", icon: <List /> }, { value: "map", label: "Map", icon: <MapIcon /> }]} />
            <Button size="sm" onClick={() => ws.openQuickAdd({ kind: "place", cityId: city.id })}>
              <Plus /> <span className="max-sm:sr-only">Add place</span>
            </Button>
          </div>
        }
      >
        <span id="places-title">Places</span>
      </SectionTitle>
      {onMap && hasMap ? (
        mapNode
      ) : !places.length ? (
        <EmptyState icon={MapPin} title={`Nothing saved in ${city.name} yet`} description="Search for sights, cafés and food spots — or drop a pin." action={<Button onClick={() => ws.openQuickAdd({ kind: "place", cityId: city.id })}><Plus /> Add a place</Button>} />
      ) : (
        <CityPlaces places={places} links={placeLinks} dayOf={dayOf} days={days} onSchedule={(p, dayId) => schedule(p, dayId)} />
      )}
    </section>
  );

  return (
    <PageTransition className="flex flex-col gap-6">
      <Hero
        coverUrl={city.cover_url}
        seed={city.id}
        icon={Building2}
        alt={city.name}
        topLeft={
          <Link href={`/countries/${city.trip_country_id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/40 px-3 text-xs font-medium text-white backdrop-blur-md hover:bg-black/55">
            ← {city.flag} {city.country_name}
          </Link>
        }
        actions={
          <>
            <CoverActions kind="city" id={city.id} attribution={attribution} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <HeroButton aria-label="City actions" className="w-9 justify-center px-0">
                  <MoreHorizontal />
                </HeroButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil /> Edit city
                </DropdownMenuItem>
                {!city.arrive_date && !city.depart_date && city.status !== "visited" && (
                  <DropdownMenuItem onSelect={markVisited}>
                    <Check /> Mark as visited without dates
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={onDelete}>
                  <Trash2 /> Delete city
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      >
        <GeoStatusChip status={city.display} onPhoto />
        <h1 className="mt-3 text-[40px] font-semibold leading-none sm:text-[56px]">{city.name}</h1>
        <p className="mt-2 text-sm text-white/85">
          {[dateText, stayText, pluralize(places.length, "place")].filter(Boolean).join(" · ")}
        </p>
        {localTime && (
          <p className="mt-1 text-sm text-white/85" data-testid="local-time">
            {localTime}
          </p>
        )}
        <div className="mt-4">
          <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)} className="border-white/20 bg-white/15 text-white backdrop-blur hover:bg-white/25">
            <Pencil /> Edit details
          </Button>
        </div>
      </Hero>

      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        {/* Two columns from lg up, each as tall as its own content. Below lg the columns dissolve into one stack
            ordered by `order`, which puts Stay and Getting in & out right after the hero. */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start">
          <div className="max-lg:contents lg:col-span-8 lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
            {placesSection}
            {events ? <div className="min-w-0 max-lg:order-3">{events}</div> : null}
            {food ? <div className="min-w-0 max-lg:order-3">{food}</div> : null}
            {!onMap && hasMap && (
              <section className="min-w-0 max-lg:order-4" aria-labelledby="map-title">
                <SectionTitle>
                  <span id="map-title">City map</span>
                </SectionTitle>
                {mapNode}
              </section>
            )}
            <div className="min-w-0 max-lg:order-1">
              <CityStayCard
                stays={stays}
                baseCurrency={baseCurrency}
                draft={{ trip_id: tripId, trip_country_id: city.trip_country_id, city_id: city.id, type: "hotel", start_at: city.arrive_date ?? "", end_at: city.depart_date ?? "" }}
              />
            </div>
            <div className="min-w-0 max-lg:order-2">
              <CityLegsCard cityId={city.id} arrival={arrival} departure={departure} bookings={bookings} transfers={transfers} onEditArrival={() => setEditOpen(true)} />
            </div>
            <section className="min-w-0 max-lg:order-11" aria-labelledby="notes-title">
              <SectionTitle>
                <span id="notes-title">Notes</span>
              </SectionTitle>
              <NotesEditor initial={city.notes} onSave={(v) => saveCityNotes(city.id, v)} placeholder={`Neighbourhoods, transport tips, what to try in ${city.name}…`} />
            </section>
          </div>
          <aside className="max-lg:contents lg:col-span-4 lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
            {city.lat != null && city.lng != null && (
              <div className="min-w-0 max-lg:order-5">
                <CityClimateCard lat={city.lat} lng={city.lng} arrive={city.arrive_date ?? stay.arrive} depart={city.depart_date ?? stay.depart} />
              </div>
            )}
            <div className="min-w-0 max-lg:order-6">
              <CityDaysCard rows={rows} cityName={city.name} countryId={city.trip_country_id} next={next} canDrop={places.length > 0} />
            </div>
            <div className="min-w-0 max-lg:order-7">
              <CityBudgetCard budget={budget} cityId={city.id} budgetHref={`/countries/${city.trip_country_id}?tab=budget&city=${city.id}`} baseCurrency={baseCurrency} fx={fx} />
            </div>
            <div className="min-w-0 max-lg:order-8">
              <CityLocalInfo cityId={city.id} cityName={city.name} info={localInfo} notes={city.notes} />
            </div>
            {city.country_code && (
              <div className="flex min-w-0 flex-col gap-6 max-lg:order-9">
                <CountryPhraseList cca2={city.country_code} kind="favorites" title="Phrases" />
                <CountryPhraseList cca2={city.country_code} kind="emergency" />
              </div>
            )}
            {inspiration ? <div className="min-w-0 max-lg:order-10">{inspiration}</div> : null}
            <div className="min-w-0 max-lg:order-10">{memoriesSection}</div>
          </aside>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <div className="pointer-events-none max-w-64 truncate rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium shadow-lg">{dragging.name}</div>}
        </DragOverlay>
      </DndContext>

      {editOpen && <CityEditDialog open onOpenChange={setEditOpen} city={city} previousStop={previousStop} isFirstStop={isFirstStop} context={editContext} />}
    </PageTransition>
  );
}
