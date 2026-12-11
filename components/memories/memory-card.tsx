"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarDays, Heart, Images, Lock, MapPin, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteMemory, patchMemory, setMemoryFlags } from "@/actions/memories";
import type { MemoryVM } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import { isLongText } from "@/lib/memory-filters";
import { coverFirst, MEMORY_TYPE_HINT, MEMORY_TYPE_LABEL, moodLabel, type MemoryConflict, type MemoryType } from "@/lib/memory-checks";
import { dayHref, dayLabel, placeHref, type LinkDay, type LinkPlace } from "@/lib/memory-links";
import { photoFrame, weatherOf, weatherText } from "@/lib/memory-view";
import { weatherFromCode } from "@/lib/climate";
import { cn } from "@/lib/utils";

import { Markdown } from "@/components/common/markdown";
import { PhotoGrid } from "@/components/photos/photo-grid";
import { ShareDialog } from "@/components/share/share-dialog";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import type { PhotoView } from "@/lib/types";
import { Emoji, useEmojiName } from "@/components/common/emoji";
import { fmtTemp } from "@/lib/format";

type CountryRef = { id: string; name: string; flag: string };
type CityRef = { id: string; name: string };

const chip = "inline-flex h-7 max-w-full items-center gap-1 rounded-full px-2.5 text-xs font-medium";

/**
 * The card's photo. An ordinary photo fills its frame (object-fit: cover), the frame's height following the
 * photo's shape up to 420 px (280 px on a phone), so there is never an empty band. A panorama, a very tall
 * photo or a screenshot is shown whole, on a blurred copy of itself.
 */
export function CardPhoto({ photo, alt, onClick, label, children }: { photo: PhotoView; alt: string; onClick: () => void; label: string; children?: React.ReactNode }) {
  const frame = photoFrame(photo.width, photo.height);
  const src = photo.medium_url ?? photo.url ?? photo.thumb_url ?? undefined;
  return (
    <button type="button" onClick={onClick} className="group relative block max-h-[280px] w-full overflow-hidden bg-surface-2 md:max-h-[420px]" style={{ aspectRatio: frame.ratio }} aria-label={label}>
      {frame.contain ? (
        <>
          <img src={photo.thumb_url ?? src} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-70 blur-2xl" />
          <img src={src} alt={alt} loading="lazy" className="absolute inset-0 size-full object-contain" />
        </>
      ) : (
        <img src={src} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />
      )}
      {children}
    </button>
  );
}

export function MemoryCard({
  m,
  country,
  city,
  place,
  day,
  dayCity,
  type,
  conflicts,
  highlighted,
  activeTag,
  onEdit,
  onTag,
  onPhotos,
}: {
  m: MemoryVM;
  country?: CountryRef;
  city?: CityRef;
  place?: LinkPlace;
  day?: LinkDay;
  dayCity?: string | null;
  type: MemoryType;
  conflicts: MemoryConflict[];
  highlighted: boolean;
  activeTag: string;
  onEdit: () => void;
  onTag: (tag: string) => void;
  onPhotos: () => void;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [sharing, setSharing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [favorite, setFavorite] = useState<boolean | null>(null);
  const confirm = useConfirm();
  const [, start] = useTransition();
  const photos = coverFirst(m.photos, m.cover_photo_id);
  const main = photos[0];
  const long = isLongText(m.body);
  const where = [city?.name, country ? `${country.flag} ${country.name}` : null].filter(Boolean).join(" · ");
  const fav = favorite ?? m.favorite ?? false;
  const weather = weatherOf(m.weather);
  const WeatherIcon = weather ? weatherFromCode(weather.code).icon : null;
  const preset = moodLabel(m.mood);
  const emojiName = useEmojiName(m.mood, Boolean(preset));
  const mood = preset ?? emojiName;

  const toggleFavorite = () =>
    start(async () => {
      setFavorite(!fav);
      const res = await setMemoryFlags(m.id, { favorite: !fav });
      if (!res.ok) {
        setFavorite(fav);
        toast.error(res.error);
      }
    });

  return (
    <article id={`memory-${m.id}`} className={cn("card scroll-mt-28 overflow-hidden transition-shadow", highlighted && "ring-2 ring-accent")}>
      {main && (
        <CardPhoto photo={main} alt={main.caption ?? m.title ?? ""} onClick={onPhotos} label={photos.length > 1 ? tx("memories.memoryCard.openPhotos", { photosCount: photos.length }) : tx("memories.card.openPhoto")}>
          {photos.length > 1 && (
            <span className="absolute bottom-3 right-3 inline-flex h-7 items-center gap-1.5 rounded-full bg-black/55 px-2.5 text-xs font-medium text-white backdrop-blur" data-testid="more-photos">
              <Images className="size-3.5" /> +{tr("units.photos", { count: photos.length - 1 })}
            </span>
          )}
        </CardPhoto>
      )}
      <div className="flex flex-col gap-2 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
              <span>{fmtDate(m.date, "EEEE, dd MMM yyyy")}</span>
              {weather && WeatherIcon && (
                <Tooltip content={`${weather.label} · ${fmtTemp(weather.tmin, { unit: false })} to ${fmtTemp(weather.tmax)}`}>
                  <span className="num inline-flex items-center gap-1" data-testid="memory-weather">
                    · <WeatherIcon className="size-3.5" /> {weatherText(weather)}
                  </span>
                </Tooltip>
              )}
              {m.mood ? (
                <Tooltip content={mood ?? m.mood}>
                  <span className="text-lg leading-none">
                    <Emoji emoji={m.mood} label={mood ?? tx("memories.filter.mood")} />
                  </span>
                </Tooltip>
              ) : null}
              <Tooltip content={MEMORY_TYPE_HINT[type]}>
                <span className={cn("inline-flex h-5 items-center rounded-full px-1.5 text-[11px] font-medium", type === "during" ? "bg-surface-2 ring-1 ring-border" : "bg-accent-soft text-ink")}>{MEMORY_TYPE_LABEL[type]}</span>
              </Tooltip>
              {m.is_private && (
                <Tooltip content={tx("memories.card.privateTooltip")}>
                  <Lock className="size-3.5" aria-label={tx("memories.card.private")} />
                </Tooltip>
              )}
              {conflicts.length > 0 && <ConflictBadge memoryId={m.id} conflicts={conflicts} onEdit={onEdit} />}
            </p>
            {m.title && <h3 className="mt-0.5 text-[22px] font-semibold leading-tight">{m.title}</h3>}
          </div>
          <div className="flex shrink-0 items-center">
            <button type="button" onClick={toggleFavorite} aria-pressed={fav} aria-label={fav ? tx("memories.card.removeFavourite") : tx("memories.card.addFavourite")} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-ink/5">
              <Heart className={cn("size-4", fav && "fill-danger text-danger")} />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger className="grid size-9 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={tx("memories.card.actions")}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil /> {tx("common.edit")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => (m.is_private ? toast.info(tx("memories.card.privateShare")) : setSharing(true))}>
                  <Share2 /> {tx("common.share")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onSelect={async () => {
                    const own = m.photos.filter((p) => p.entity_type === "memory").length;
                    if (!(await confirm({ title: tx("memories.card.deleteTitle"), description: own ? tx("memories.memoryCard.itsWillDeletedToo", { photos: tr("units.photos", { count: own }) }) : undefined, confirmLabel: tx("memories.card.deleteAction") }))) return;
                    start(async () => {
                      const res = await deleteMemory(m.id);
                      if (!res.ok) toast.error(res.error);
                      else toast.success(tx("memories.card.deleted"));
                    });
                  }}
                >
                  <Trash2 /> {tx("memories.drafts.deleteConfirm")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {m.body && (
          <div>
            <div className={cn(long && !expanded && "max-h-36 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]")}>
              <Markdown>{m.body}</Markdown>
            </div>
            {long && (
              <button type="button" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-accent">
                {expanded ? tx("common.showLess") : tx("common.readMore")}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {where && (
            <Link href={city ? `/cities/${city.id}` : `/countries/${country!.id}`} className={cn(chip, "bg-surface-2 text-ink/80 ring-1 ring-border")}>
              <MapPin className="size-3.5 shrink-0 text-accent" />
              <span className="truncate">{where}</span>
            </Link>
          )}
          {place && (
            <Link href={placeHref(place.id)} className={cn(chip, "bg-accent-soft")} title={tx("memories.card.openPlace")}>
              <MapPin className="size-3.5 shrink-0 text-accent" />
              <span className="truncate">{place.name}</span>
            </Link>
          )}
          {day && (
            <Link href={dayHref(day)} className={cn(chip, "bg-accent-soft")} title={tx("memories.card.openDay")}>
              <CalendarDays className="size-3.5 shrink-0 text-accent" />
              <span className="truncate">{dayLabel(day, dayCity)}</span>
            </Link>
          )}
          {m.tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTag(t)}
              aria-pressed={activeTag === t}
              title={activeTag === t ? tx("memories.card.allTags") : tx("memories.card.onlyTag", { tag: t })}
              className={cn(chip, activeTag === t ? "bg-ink text-bg" : "bg-surface-2 text-muted ring-1 ring-border hover:text-ink")}
            >
              #{t}
            </button>
          ))}
        </div>
        <div className="pt-1">
          <PhotoGrid photos={[]} entityType="memory" entityId={m.id} addVariant="pill" columns="hidden" />
        </div>
      </div>
      {sharing && <ShareDialog kind="memory" targetId={m.id} title={m.title ?? tx("memories.card.thisMemory")} enabled={ws.sharingEnabled} onOpenChange={setSharing} />}
    </article>
  );
}

/** The small ⚠ beside the date: what disagrees, with a one-click fix. Nothing changes until I click one. */
export function ConflictBadge({ memoryId, conflicts, onEdit }: { memoryId: string; conflicts: MemoryConflict[]; onEdit: () => void }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const fix = (patch: Parameters<typeof patchMemory>[1]) =>
    start(async () => {
      const res = await patchMemory(memoryId, patch);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("memories.composer.updated"));
      setOpen(false);
    });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={conflicts[0]!.message} data-testid="memory-conflict" className="inline-flex h-5 items-center gap-1 rounded-full bg-planned-soft px-1.5 text-[11px] font-medium text-[#8a5a0c] dark:text-planned">
          <AlertTriangle className="size-3" /> {t("memories.checks.badge")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <ul className="flex flex-col gap-3">
          {conflicts.map((c) => (
            <li key={c.kind} className="flex flex-col gap-2 text-sm">
              <p className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b57a14] dark:text-planned" /> {c.message}
              </p>
              <div className="flex flex-wrap gap-1.5 pl-6">
                {c.fixes.map((f) => (
                  <Button key={f.label} size="sm" variant="secondary" className="h-8" disabled={pending} onClick={() => ("patch" in f ? fix(f.patch) : (setOpen(false), onEdit()))}>
                    {f.label}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
