"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, CalendarPlus, ChevronRight, Clock, ExternalLink, Loader2, MapPin, Heart, Navigation, Pencil, Phone, Ticket, Timer, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { deletePlace, restorePlaceMustSee, schedulePlace, setPlaceRating, setPlacesMustSee, setPlaceStatus } from "@/actions/places";
import { fmtDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { PlaceVM } from "@/lib/data";
import { directionsUrl, hasPin, stopTimeLabel, suggestedDay } from "@/lib/place-list";
import { PLACE_STATUSES, type PhotoView, type PlaceCategory, type PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_STATUS_META } from "@/lib/status";
import { cn, gradientFor } from "@/lib/utils";
import { plannedBecause, visitCheck, type PlaceDayRef } from "@/lib/place-status";
import { formatDuration, nearbyPlaces } from "@/lib/place-visit";
import { usePlaceMoney } from "@/hooks/use-place-money";
import { CostText, RatingStars, VisitPrompt } from "@/components/places/place-bits";
import { CollectionPrompt } from "@/components/places/collection-prompt";
import { Tooltip } from "@/components/ui/tooltip";
import { Cover } from "@/components/common/cover";
import { CoverActions } from "@/components/cover/cover-actions";
import { Markdown } from "@/components/common/markdown";
import { PhotoGrid } from "@/components/photos/photo-grid";
import { MapView } from "@/components/map/map";
import { Button } from "@/components/ui/button";
import { InlineConfirmButton } from "@/components/ui/confirm";
import { Input, NativeSelect } from "@/components/ui/input";

export type PlaceStop = {
  id: string;
  title: string;
  day_number: number;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  trip_country_id: string;
  day_id: string;
};

/** A day of the place's own country, offered by Add to itinerary. */
export type PlaceDayOption = { id: string; day_number: number; date: string | null; city_id: string | null; city_name: string; title: string | null };

/** The ticket line: "Ticket needed · €12 · not booked". Nothing when none is needed. */
function ticketLabel(p: PlaceVM) {
  if (!p.ticket_needed) return null;
  return tr("places.drawer.ticketLine", { price: p.ticket_price != null ? formatMoney(Number(p.ticket_price), p.cost_currency ?? "USD") : "none", booked: p.ticket_booked ? "yes" : "no" });
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "");
  }
};

const dayHref = (countryId: string, dayId: string) => `/itinerary?country=${countryId}&day=${dayId}`;

function dayLabel(d: { day_number: number; date: string | null }) {
  return d.date ? tr("places.drawer.dayLabelDated", { number: d.day_number, date: fmtDate(d.date, "EEE d MMM") }) : tr("places.drawer.dayLabel", { number: d.day_number });
}

function AddToItinerary({ place, days, country, onDone }: { place: PlaceVM; days: PlaceDayOption[]; country: { id: string; name: string } | null; onDone: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [dayId, setDayId] = useState(() => suggestedDay(days, place.city_id)?.id ?? "");
  const [time, setTime] = useState("");
  const [pending, start] = useTransition();
  if (!country || !days.length) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3 text-sm" data-testid="add-to-itinerary">
        <p className="text-muted">{country?.name ? t("places.drawer.noDaysFor", { country: country.name }) : t("places.drawer.noDays")}</p>
        {country && (
          <Button asChild size="sm" variant="secondary" className="self-start">
            <Link href={`/itinerary?country=${country.id}`}>
              {t("places.drawer.openPlanner")} <ChevronRight />
            </Link>
          </Button>
        )}
      </div>
    );
  }
  const submit = () =>
    start(async () => {
      const res = await schedulePlace(place.id, dayId, time || null);
      if (!res.ok) return void toast.error(res.error);
      const day = days.find((d) => d.id === dayId)!;
      toast.success(t("places.drawer.addedTo", { day: dayLabel(day) }), { action: { label: t("places.drawer.openDay"), onClick: () => router.push(dayHref(country.id, day.id)) } });
      onDone();
    });
  return (
    <form
      className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-2 p-3"
      data-testid="add-to-itinerary"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-[13px] font-medium">
          {t("places.bulk.day")}
          <NativeSelect value={dayId} onChange={(e) => setDayId(e.target.value)} aria-label={t("places.bulk.day")}>
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                {dayLabel(d)}
                {d.city_name ? ` · ${d.city_name}` : ""}
                {d.city_id === place.city_id ? " ★" : ""}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">
          {t("places.dialog.time")} <span className="sr-only">{t("common.optionalSuffix")}</span>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t("places.drawer.startTimeOptional")} />
        </label>
      </div>
      <p className="text-xs text-muted">{t("places.drawer.suggestedDays", { city: place.city_name || t("places.drawer.thisCity") })}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          {t("places.import.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={pending || !dayId}>
          {pending && <Loader2 className="animate-spin" />} {t("places.drawer.addToDay")}
        </Button>
      </div>
    </form>
  );
}

export function PlaceDrawerContent({
  place,
  photos,
  attribution,
  stops,
  days = [],
  country = null,
  scheduleDays = [],
  today,
  onEdit,
  allPlaces = [],
  onOpenPlace = () => {},
  onDeleted,
}: {
  place: PlaceVM;
  photos: PhotoView[];
  attribution: string | null;
  stops: PlaceStop[];
  days?: PlaceDayOption[];
  country?: { id: string; name: string } | null;
  /** Every day this place is on, for the Planned reason and the "Did you visit it?" prompt. */
  scheduleDays?: PlaceDayRef[];
  today: string;
  onEdit: (section?: "visit") => void;
  /** Every place in view, so the ones close by can be listed. */
  allPlaces?: PlaceVM[];
  onOpenPlace?: (id: string) => void;
  onDeleted: () => void;
}) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [scheduling, setScheduling] = useState(false);
  const meta = PLACE_CATEGORY_META[place.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
  const money = usePlaceMoney();
  const cost = money.parts(place);
  const check = visitCheck(place.status, scheduleDays, today);
  const pinned = hasPin(place);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? t("common.failed"));
    });

  const hasHours = Boolean(place.opening_hours);
  const hasDuration = Boolean(place.visit_minutes);
  const hasLink = Boolean(place.url);
  const hasNotes = Boolean(place.notes);
  const ticket = ticketLabel(place);
  const rows = [
    hasHours && { icon: Clock, key: "hours", label: t("places.drawer.openingHours"), body: <dd>{place.opening_hours}</dd> },
    hasDuration && { icon: Timer, key: "duration", label: t("places.drawer.visitTime"), body: <dd>{formatDuration(place.visit_minutes!)}</dd> },
    cost && { icon: Wallet, key: "cost", label: t("places.drawer.cost"), body: <dd><CostText parts={cost} /></dd> },
    ticket && {
      icon: Ticket,
      key: "ticket",
      label: t("places.drawer.tickets"),
      body: (
        <dd className="flex flex-col gap-0.5">
          <span>{ticket}</span>
          {place.ticket_url && (
            <a href={place.ticket_url} target="_blank" rel="noopener noreferrer" className="break-all text-accent">
              {hostOf(place.ticket_url)}
            </a>
          )}
          {place.ticket_booking_id && (
            <Link href="/bookings" className="text-accent">
              {t("places.dialog.openBooking")}
            </Link>
          )}
        </dd>
      ),
    },
    place.phone && { icon: Phone, key: "phone", label: t("places.drawer.phone"), body: <dd><a href={`tel:${place.phone}`} className="text-accent">{place.phone}</a></dd> },
    hasLink && {
      icon: ExternalLink,
      key: "link",
      label: t("places.drawer.link"),
      body: (
        <dd className="min-w-0">
          <a href={place.url!} target="_blank" rel="noopener noreferrer" className="break-all text-accent">
            {hostOf(place.url!)}
          </a>
        </dd>
      ),
    },
  ].filter(Boolean) as { icon: typeof MapPin; key: string; label: string; body: React.ReactNode }[];
  // One link for everything still empty, instead of a row of blanks.
  const missing = !hasHours || !hasDuration || !cost || !hasLink || !hasNotes;
  const nearby = nearbyPlaces(place, allPlaces);

  return (
    <div className="flex flex-col">
      {place.cover_url ? (
        <Cover src={place.cover_url} alt={place.name} seed={place.id} icon={meta.icon} eager className="aspect-[16/10] shrink-0">
          <div className="photo-gradient absolute inset-0" />
          <div className="absolute left-4 top-4 md:right-14 md:left-auto">
            <CoverActions kind="place" id={place.id} attribution={attribution} />
          </div>
          <div className="absolute inset-x-5 bottom-4 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-xs font-medium backdrop-blur">
              <meta.icon className="size-3.5" /> {meta.label}
            </span>
            <h2 className="mt-2 text-[30px] font-semibold leading-tight">{place.name}</h2>
            {place.city_name && <p className="text-sm text-white/85">{place.city_name}</p>}
          </div>
        </Cover>
      ) : (
        // No photo yet: a compact header, so the details start near the top instead of under a placeholder.
        <div className="flex items-start gap-3 border-b border-border px-5 pb-4 pt-6 md:pr-14" data-testid="place-compact-header">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl" style={{ background: gradientFor(place.id) }}>
            <meta.icon className="size-5 text-white/90" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <meta.icon className="size-3.5" style={{ color: meta.color }} /> {meta.label}
              {place.city_name ? ` · ${place.city_name}` : ""}
            </p>
            <h2 className="break-words text-2xl font-semibold leading-tight">{place.name}</h2>
          </div>
          <div className="shrink-0 [&_button]:bg-black/55 [&_button]:hover:bg-black/70">
            <CoverActions kind="place" id={place.id} attribution={attribution} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5 p-5">
        <div className="flex flex-wrap gap-2" data-testid="place-actions">
          <Button size="sm" variant="secondary" onClick={() => onEdit()}>
            <Pencil /> {t("common.editDetails")}
          </Button>
          {pinned && (
            <Button asChild size="sm" variant="secondary">
              <a href={directionsUrl({ lat: place.lat!, lng: place.lng! })} target="_blank" rel="noopener noreferrer">
                <Navigation /> {t("places.drawer.directions")}
              </a>
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            aria-pressed={Boolean(place.must_see)}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await setPlacesMustSee([place.id], !place.must_see);
                if (!res.ok) return void toast.error(res.error);
                toast.success(place.must_see ? t("places.mustSeeOff") : t("places.mustSeeOn"), { action: { label: t("common.undo"), onClick: () => void restorePlaceMustSee(res.data.previous) } });
              })
            }
          >
            <Heart className={cn(place.must_see && "fill-accent text-accent")} /> {place.must_see ? t("places.dialog.mustSee") : t("places.card.markMustSee")}
          </Button>
          <Button size="sm" variant={scheduling ? "primary" : "secondary"} aria-expanded={scheduling} onClick={() => setScheduling((s) => !s)}>
            <CalendarPlus /> {t("places.drawer.addToItinerary")}
          </Button>
        </div>
        {scheduling && <AddToItinerary place={place} days={days} country={country} onDone={() => setScheduling(false)} />}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("places.table.status")}>
            {PLACE_STATUSES.map((s) => {
              const planned = s === "planned";
              const chip = (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={place.status === s}
                  aria-disabled={planned || undefined}
                  disabled={pending}
                  onClick={() => {
                    if (planned) return;
                    // Planned follows the itinerary, so a place on a day can't be set back to Want to go from here.
                    if (s === "want" && place.status === "planned") return void toast.info(t("places.plannedStays", { reason: plannedBecause(scheduleDays) }));
                    run(() => setPlaceStatus(place.id, s as PlaceStatus));
                  }}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium",
                    planned && "cursor-default",
                    place.status === s ? "border-transparent text-ink" : "border-border text-muted hover:text-ink",
                    planned && place.status !== s && "opacity-60",
                  )}
                  style={place.status === s ? { background: PLACE_STATUS_META[s].soft } : undefined}
                >
                  <span className="size-2 rounded-full" style={{ background: PLACE_STATUS_META[s].color }} />
                  {PLACE_STATUS_META[s].label}
                </button>
              );
              return planned ? (
                <Tooltip key={s} content={scheduleDays.length ? plannedBecause(scheduleDays) : t("places.plannedNoDay")}>
                  {chip}
                </Tooltip>
              ) : (
                chip
              );
            })}
          </div>
          {check && <VisitPrompt place={place} day={check} />}
          <CollectionPrompt place={place} />
          {place.status === "visited" && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[13px] font-medium">{place.rating ? t("places.yourRating") : t("places.rateIt")}</span>
              <RatingStars value={place.rating} disabled={pending} onChange={(n) => run(() => setPlaceRating(place.id, n))} />
              {place.rating ? <span className="text-xs text-muted">{place.rating}/5</span> : null}
            </div>
          )}
        </div>
        {place.address && (
          <dl className="text-sm" data-testid="place-address">
            <div className="flex gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-accent" />
              <dd>{place.address}</dd>
            </div>
          </dl>
        )}
        {pinned && <MapView hidePoi className="h-44 rounded-xl" markers={[{ id: place.id, lat: place.lat!, lng: place.lng!, label: place.name, color: meta.color, glyph: "" }]} zoom={15} />}
        {rows.length > 0 && (
          <dl className="flex flex-col gap-3 text-sm" data-testid="place-details">
            {rows.map((d) => (
              <div key={d.key} className="flex gap-3">
                <d.icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span className="sr-only">{d.label}</span>
                {d.body}
              </div>
            ))}
          </dl>
        )}
        {missing && (
          <button type="button" onClick={() => onEdit("visit")} className="self-start text-[13px] font-medium text-accent" data-testid="add-details">
            {t("places.drawer.addDetails")}
          </button>
        )}
        {stops.length > 0 && (
          <div>
            <p className="eyebrow mb-2">{t("places.drawer.inItinerary")}</p>
            <ul className="flex flex-col gap-1" data-testid="place-stops">
              {stops.map((s) => {
                const time = stopTimeLabel(s.start_time, s.end_time);
                return (
                  <li key={s.id}>
                    <Link href={dayHref(s.trip_country_id, s.day_id)} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-ink/5" aria-label={t("places.drawer.openInPlanner", { day: dayLabel(s) })}>
                      <CalendarDays className="size-4 shrink-0 text-accent" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">
                          {dayLabel(s)}
                          {time && <span className="num font-normal text-muted"> · {time}</span>}
                        </span>
                        {s.title !== place.name && <span className="truncate text-xs text-muted">{s.title}</span>}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {nearby.length > 0 && (
          <div>
            <p className="eyebrow mb-2">{t("places.drawer.nearby")}</p>
            <ul className="flex flex-col gap-1" data-testid="place-nearby">
              {nearby.map((n) => {
                const nm = PLACE_CATEGORY_META[n.place.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
                return (
                  <li key={n.place.id}>
                    <button type="button" onClick={() => onOpenPlace(n.place.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-ink/5">
                      <nm.icon className="size-4 shrink-0" style={{ color: nm.color }} />
                      <span className="min-w-0 flex-1 truncate font-medium">{n.place.name}</span>
                      <span className="num shrink-0 text-xs text-muted">{t("places.drawer.walk", { minutes: n.minutes })}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {place.source?.startsWith("Saved from: ") ? (
          <p className="text-sm">
            <span className="text-muted">{t("places.drawer.savedFromLabel")} </span>
            {place.source_url ? (
              <a href={place.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent hover:underline">
                {place.source.slice("Saved from: ".length)} ↗
              </a>
            ) : (
              place.source.slice("Saved from: ".length)
            )}
          </p>
        ) : null}
        {place.notes && (
          <div>
            <p className="eyebrow mb-1">{t("common.notes")}</p>
            <Markdown>{place.notes}</Markdown>
          </div>
        )}
        <div>
          <p className="eyebrow mb-2">{t("common.photos")}</p>
          <PhotoGrid photos={photos.filter((p) => p.source === "upload")} entityType="place" entityId={place.id} columns="grid-cols-3 sm:grid-cols-4" />
        </div>
        <div className="flex items-center border-t border-border pt-4">
          <InlineConfirmButton
            icon={<Trash2 />}
            label={t("places.drawer.deletePlace")}
            onConfirm={async () => {
              const res = await deletePlace(place.id);
              if (!res.ok) return void toast.error(res.error);
              toast.success(t("places.drawer.deleted"));
              onDeleted();
            }}
          />
        </div>
      </div>
    </div>
  );
}
