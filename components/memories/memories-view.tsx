"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BookOpen, Camera, ChevronDown, Clapperboard, Images, Map as MapIcon, MoreHorizontal, Play, Rows3, SearchX, Share2 } from "lucide-react";
import type { MemoryVM } from "@/lib/data";
import { fmtDate, fmtMonth, monthKey } from "@/lib/dates";
import { clearFilters, filterMemories, filterOptions, writeFilters, type MemoryFilters } from "@/lib/memory-filters";
import { coverFirst, isDraft, memoryConflicts, memoryTypeOf, photoLabelValues, type MemoryConflict, type MemoryType } from "@/lib/memory-checks";
import type { LinkDay, LinkPlace } from "@/lib/memory-links";
import type { PromptDay } from "@/lib/memory-prompt";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { useSectionParam } from "@/components/common/embedded";
import { PageTransition } from "@/components/common/motion";
import { MemoryComposerCard, MemoryEditDialog } from "@/components/forms/memory-composer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/shell/workspace";
import { CheckMemoriesDialog } from "./check-memories-dialog";
import { DailyPrompt } from "./daily-prompt";
import { MemoryCard } from "./memory-card";
import { MemoryDrafts } from "./memory-drafts";
import { MemoryFilterBar } from "./memory-filter-bar";
import { MemoryMap } from "./memory-map";
import { MemoryPhotoViewer, type ViewerItem } from "./memory-photo-viewer";
import { PhotoDateMark, usePlaceName } from "./photo-suggestion";
import { MemorySlideshow, type SlideItem } from "./memory-slideshow";
import { SlideshowVideoDialog } from "./slideshow-video-dialog";
import { ShareMemoriesDialog } from "./share-memories-dialog";

type CityLite = { id: string; name: string; trip_country_id: string; lat: number | null; lng: number | null; arrive_date: string | null; depart_date: string | null };
type CountryLite = { id: string; code: string; name: string; flag: string };
type TripLite = { id: string; title: string; start: string | null; end: string | null };
const TABS = ["timeline", "gallery", "map"];

export function MemoriesView({
  memories: everything,
  countries,
  cities,
  places,
  days,
  trips,
  defaultTrip,
  promptDays,
  focus,
  initialTab,
  initialFilters,
}: {
  /** Published memories and drafts: drafts are listed on their own above the timeline. */
  memories: MemoryVM[];
  countries: CountryLite[];
  cities: CityLite[];
  places: LinkPlace[];
  days: LinkDay[];
  trips: TripLite[];
  /** The trip the page starts on (the sidebar's), "" for all. */
  defaultTrip: string;
  promptDays: PromptDay[];
  focus: string | null;
  initialTab: string;
  initialFilters: MemoryFilters;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const memories = useMemo(() => everything.filter((m) => !isDraft(m)), [everything]);
  const drafts = useMemo(() => everything.filter(isDraft), [everything]);
  const [tab, setTab] = useState(TABS.includes(initialTab) ? initialTab : "timeline");
  const [filters, setFilters] = useState<MemoryFilters>(initialFilters);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(focus);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; index: number; openable: boolean } | null>(null);
  const [dialog, setDialog] = useState<"check" | "slideshow" | "video" | "share" | null>(null);

  const ctx = useMemo(() => ({ countries, cities, places, trips }), [countries, cities, places, trips]);
  const inTrip = useMemo(() => (filters.trip ? memories.filter((m) => m.trip_id === filters.trip) : memories), [memories, filters.trip]);
  const options = useMemo(() => filterOptions(inTrip, ctx), [inTrip, ctx]);
  const shown = useMemo(() => filterMemories(memories, filters, ctx), [memories, filters, ctx]);
  const editing = editingId ? everything.find((m) => m.id === editingId) : undefined;
  const trip = trips.find((t) => t.id === filters.trip) ?? null;

  const byId = useMemo(
    () => ({
      country: new Map(countries.map((c) => [c.id, c])),
      city: new Map(cities.map((c) => [c.id, c])),
      place: new Map(places.map((p) => [p.id, p])),
      day: new Map(days.map((d) => [d.id, d])),
      trip: new Map(trips.map((t) => [t.id, t])),
    }),
    [countries, cities, places, days, trips],
  );
  const linksOf = useCallback(
    (m: MemoryVM) => {
      const place = m.place_id ? byId.place.get(m.place_id) : undefined;
      const city = byId.city.get(m.city_id ?? place?.city_id ?? "");
      const country = byId.country.get(m.trip_country_id ?? city?.trip_country_id ?? "");
      const day = m.itinerary_day_id ? byId.day.get(m.itinerary_day_id) : undefined;
      return { place, city, country, day };
    },
    [byId],
  );
  const whereOf = useCallback(
    (m: MemoryVM) => {
      const { place, city, country } = linksOf(m);
      return [place?.name, city?.name, country ? `${country.flag} ${country.name}` : null].filter(Boolean).join(" · ") || null;
    },
    [linksOf],
  );
  const typeOf = useCallback((m: MemoryVM): MemoryType => {
    const t = byId.trip.get(m.trip_id);
    return memoryTypeOf(m, t?.start, t?.end);
  }, [byId]);
  const conflicts = useMemo(() => {
    const out = new Map<string, MemoryConflict[]>();
    for (const m of memories) {
      const list = memoryConflicts(m, { days, cities, places });
      if (list.length) out.set(m.id, list);
    }
    return out;
  }, [memories, days, cities, places]);

  // Filters live in the URL, so a reload or a shared link keeps them.
  useEffect(() => {
    window.history.replaceState(null, "", writeFilters(new URL(window.location.href), filters, defaultTrip));
  }, [filters, defaultTrip]);

  /** Month groups; with one trip picked, "Before the trip" and "After the trip" get sections of their own. */
  const groups = useMemo(() => {
    const out = new Map<string, { label: string; list: MemoryVM[] }>();
    for (const m of shown) {
      const type = trip ? typeOf(m) : "during";
      const key = type === "during" ? monthKey(m.date) : type;
      const label = type === "before" ? tr("memories.types.beforeTrip") : type === "after" ? tr("memories.types.afterTrip") : fmtMonth(key);
      out.set(key, { label, list: [...(out.get(key)?.list ?? []), m] });
    }
    // Newest first, as the timeline reads: after, the months, before.
    return Array.from(out.entries()).sort(([a], [b]) => (a === "after" ? -1 : b === "after" ? 1 : a === "before" ? 1 : b === "before" ? -1 : b.localeCompare(a)));
  }, [shown, trip, typeOf]);

  const scrollTo = (id: string) => setTimeout(() => document.getElementById(`memory-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);

  useEffect(() => {
    if (focus) scrollTo(focus);
  }, [focus]);

  const tabParam = useSectionParam();
  const onTab = (v: string) => {
    setTab(v);
    const url = new URL(window.location.href);
    url.searchParams.set(tabParam, v);
    window.history.replaceState(null, "", url);
  };

  /** From the gallery, the map or a check: show the memory in the timeline, its group unfolded. */
  const openMemory = (id: string) => {
    const m = memories.find((x) => x.id === id);
    if (!m) return;
    if (!shown.some((x) => x.id === id)) setFilters({ ...clearFilters(""), trip: m.trip_id === defaultTrip ? defaultTrip : "" });
    setCollapsed(new Set());
    setHighlight(id);
    onTab("timeline");
    scrollTo(id);
  };

  const toggleGroup = (key: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const galleryItems = useMemo<ViewerItem[]>(
    () =>
      shown.flatMap((m) => {
        const city = linksOf(m).city?.name ?? null;
        return coverFirst(m.photos, m.cover_photo_id).map((photo) => ({ photo, memory: m, where: whereOf(m), date: photoLabelValues(photo, m, city).date }));
      }),
    [shown, whereOf, linksOf],
  );
  const slides = useMemo<SlideItem[]>(() => galleryItems.filter((i) => i.photo.url).map((i) => ({ id: i.photo.id, url: i.photo.url!, width: i.photo.width, height: i.photo.height, caption: i.photo.caption ?? i.memory.title, city: linksOf(i.memory).city?.name ?? null, date: i.date ?? i.memory.date })), [galleryItems, linksOf]);
  const photoTotal = memories.reduce((s, m) => s + m.photos.length, 0);
  const onTag = (t: string) => setFilters((f) => ({ ...f, tag: f.tag === t ? "" : t }));
  const allCollapsed = groups.length > 0 && groups.every(([k]) => collapsed.has(k));
  const moodsUsed = useMemo(() => [...new Set(inTrip.map((m) => m.mood).filter((x): x is string => Boolean(x)))], [inTrip]);
  const checkRows = useMemo(() => memories.flatMap((m) => (conflicts.has(m.id) ? [{ memory: m, conflicts: conflicts.get(m.id)! }] : [])), [memories, conflicts]);

  const noMatch = (
    <EmptyState
      compact
      icon={SearchX}
      title={tx("memories.noMatchTitle")}
      description={tx("memories.noMatchDescription")}
      action={
        <Button size="sm" variant="secondary" onClick={() => setFilters(clearFilters(defaultTrip))}>
          {tx("common.clearFilters")}
        </Button>
      }
    />
  );

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={tx("memories.menu.more")}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setDialog("check")}>
          <AlertTriangle /> {tx("memories.checks.menu")}{checkRows.length ? ` (${checkRows.length})` : ""}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setDialog("slideshow")} disabled={!slides.length}>
          <Play /> {tx("memories.menu.slideshow")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog("video")} disabled={!slides.length}>
          <Clapperboard /> {tx("memories.menu.exportVideo")}
        </DropdownMenuItem>
        {trip ? (
          <DropdownMenuItem asChild>
            <Link href={`/trips/${trip.id}/journal`}>
              <BookOpen /> {tx("memories.menu.exportJournal")}
            </Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled>
            <BookOpen /> {tx("memories.menu.exportJournalPickTrip")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setDialog("share")} disabled={!shown.length}>
          <Share2 /> {tx("memories.menu.share")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader eyebrow={tx("nav.groupTrack")} title={tx("common.memories")} description={memories.length ? `${tr("units.memories", { count: memories.length })} · ${tr("units.photos", { count: photoTotal })}` : tx("memories.subtitle")} actions={memories.length ? menu : undefined} />
      <DailyPrompt days={promptDays} />
      <MemoryComposerCard />
      <MemoryDrafts drafts={drafts} tripTitle={(id) => byId.trip.get(id)?.title ?? null} onEdit={setEditingId} />
      {!memories.length ? (
        <EmptyState icon={Camera} title={tx("memories.emptyTitle")} description={tx("memories.emptyDescription")} />
      ) : (
        <Tabs value={tab} onValueChange={onTab}>
          <div className="flex flex-col gap-4">
            <TabsList aria-label={tx("memories.views")}>
              <TabsTrigger value="timeline">
                <Rows3 /> {tx("memories.timeline")}
              </TabsTrigger>
              <TabsTrigger value="gallery">
                <Images /> {tx("memories.gallery")}
              </TabsTrigger>
              <TabsTrigger value="map">
                <MapIcon /> {tx("common.viewMap")}
              </TabsTrigger>
            </TabsList>
            <MemoryFilterBar filters={filters} onChange={setFilters} options={options} trips={trips} defaultTrip={defaultTrip} moods={moodsUsed} shown={shown.length} total={inTrip.length} />
          </div>

          <TabsContent value="timeline">
            {!shown.length ? (
              noMatch
            ) : (
              <div className="mx-auto flex max-w-2xl flex-col gap-6">
                {groups.length > 1 && (
                  <div className="-mb-3 flex justify-end">
                    <button type="button" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(groups.map(([k]) => k)))} className="text-sm font-medium text-accent">
                      {allCollapsed ? tx("memories.expandMonths") : tx("memories.collapseMonths")}
                    </button>
                  </div>
                )}
                {groups.map(([key, { label, list }]) => {
                  const open = !collapsed.has(key);
                  const photos = list.reduce((n, m) => n + m.photos.length, 0);
                  return (
                    <section key={key} aria-label={label}>
                      <h2 className="sticky top-16 z-10 -mx-1 bg-bg/85 px-1 py-1.5 backdrop-blur md:top-[72px]">
                        <button type="button" onClick={() => toggleGroup(key)} aria-expanded={open} className="flex w-full items-center gap-2 text-start">
                          <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", !open && "-rotate-90")} />
                          <span className="text-[26px] font-semibold">{label}</span>
                          <span className="num text-sm font-normal text-muted">
                            {tr("units.memories", { count: list.length })}
                            {photos ? ` · ${tr("units.photos", { count: photos })}` : ""}
                          </span>
                        </button>
                      </h2>
                      {open && (
                        <div className="mt-3 flex flex-col gap-5">
                          {list.map((m) => {
                            const { country, city, place, day } = linksOf(m);
                            return (
                              <MemoryCard
                                key={m.id}
                                m={m}
                                country={country}
                                city={city}
                                place={place}
                                day={day}
                                dayCity={day?.city_id ? byId.city.get(day.city_id)?.name : null}
                                type={typeOf(m)}
                                conflicts={conflicts.get(m.id) ?? []}
                                highlighted={highlight === m.id}
                                activeTag={filters.tag}
                                onEdit={() => setEditingId(m.id)}
                                onTag={onTag}
                                onPhotos={() => {
                                  const items = galleryItems.filter((i) => i.memory.id === m.id);
                                  setViewer({ items, index: 0, openable: false });
                                }}
                              />
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="gallery">
            {!shown.length ? (
              noMatch
            ) : galleryItems.length ? (
              <>
                <p className="num mb-3 text-sm text-muted">
                  {tr("memories.galleryCount", { photos: galleryItems.length, memories: new Set(galleryItems.map((i) => i.memory.id)).size })}
                </p>
                <ul className="columns-2 gap-2.5 sm:columns-3 lg:columns-4" data-testid="gallery-masonry">
                  {galleryItems.map((item, i) => (
                    <li key={item.photo.id} className="mb-2.5 break-inside-avoid">
                      <GalleryTile item={item} city={linksOf(item.memory).city?.name ?? null} onOpen={() => setViewer({ items: galleryItems, index: i, openable: true })} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState compact icon={Images} title={tx("memories.noPhotos")} description={tx("memories.noPhotosHint")} />
            )}
          </TabsContent>

          <TabsContent value="map">
            <MemoryMap memories={shown} places={places} cities={cities} onOpen={openMemory} />
          </TabsContent>
        </Tabs>
      )}
      {viewer && <MemoryPhotoViewer items={viewer.items} index={viewer.index} onClose={() => setViewer(null)} onOpenMemory={viewer.openable ? openMemory : undefined} />}
      {editing && <MemoryEditDialog memory={editing} onOpenChange={(o) => !o && setEditingId(null)} />}
      {dialog === "check" && <CheckMemoriesDialog rows={checkRows} onOpenChange={(o) => !o && setDialog(null)} onOpen={openMemory} onEdit={setEditingId} />}
      {dialog === "slideshow" && <MemorySlideshow slides={slides} onClose={() => setDialog(null)} />}
      {dialog === "video" && <SlideshowVideoDialog slides={slides} title={trip?.title ?? tx("common.memories")} tripId={trip?.id ?? null} onOpenChange={(o: boolean) => !o && setDialog(null)} />}
      {dialog === "share" && (
        <ShareMemoriesDialog
          memoryIds={shown.filter((m) => !m.is_private).map((m) => m.id)}
          privateCount={shown.filter((m) => m.is_private).length}
          trip={trip}
          enabled={ws.sharingEnabled}
          onOpenChange={(o) => !o && setDialog(null)}
        />
      )}
    </PageTransition>
  );
}

/** A gallery photo in its own shape, with the date and city (the photo's own when I chose them). */
function GalleryTile({ item, city, onOpen }: { item: ViewerItem; city: string | null; onOpen: () => void }) {
  const t = useTranslations();
  const { photo, memory } = item;
  const own = photo.use_own_place && photo.lat != null && photo.lng != null ? { lat: photo.lat, lng: photo.lng } : null;
  const near = usePlaceName(own);
  const label = photoLabelValues(photo, memory, city, near);
  const ratio = photo.width && photo.height ? `${photo.width} / ${photo.height}` : "3 / 4";
  return (
    <div className="relative">
      <button type="button" onClick={onOpen} className="group relative block w-full overflow-hidden rounded-xl bg-surface-2" style={{ aspectRatio: ratio }} aria-label={t("memories.openPhotoFrom", { memory: memory.title ?? fmtDate(memory.date) })}>
        {(photo.medium_url ?? photo.thumb_url) && <img src={(photo.medium_url ?? photo.thumb_url)!} alt={photo.caption ?? memory.title ?? ""} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-8 text-start text-white">
          <span className="block truncate text-[13px] font-medium">{photo.caption ?? memory.title ?? fmtDate(memory.date)}</span>
          <span className="block truncate pe-5 text-[11px] text-white/80">{[fmtDate(label.date, "d MMM yyyy"), label.place].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      {label.exifDiffers && label.exifDate && <PhotoDateMark exifDate={label.exifDate} className="absolute bottom-2 end-2 grid size-4 place-items-center rounded-full bg-white/25 text-white backdrop-blur" />}
    </div>
  );
}

