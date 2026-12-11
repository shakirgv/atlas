"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useRef, useState, useTransition } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowRightLeft, ChevronDown, Clock, Copy, CornerDownLeft, Loader2, MoonStar, MoreHorizontal, NotebookPen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addStop, deleteDay, duplicateDay, moveDay, updateDay } from "@/actions/itinerary";
import { TravelDayBadge } from "@/components/common/travel-day-badge";
import { fmtDate, todayIso } from "@/lib/dates";
import { parseStop } from "@/lib/parse-stop";
import type { CityVM } from "@/lib/data";
import type { ItineraryDay } from "@/lib/types";
import type { PlanEntry, PlanStop } from "@/lib/day-plan";
import { cn } from "@/lib/utils";
import { formatHours, LONG_DAY_HOURS, plannedMinutes } from "@/lib/place-visit";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BookingRow, StopRow, type PinState } from "./stop-row";
import type { PickerPlace } from "./place-picker";

/** A date two cities share: the label, and the city left and the one arrived in. */
export type TravelInfo = { label: string; fromId: string; toId: string };

type DayRef = { id: string; label: string; date: string | null };

export function DayCard({
  day,
  entries,
  cities,
  places,
  near,
  pinState,
  otherDays,
  allDays,
  bigTimeShift,
  travel,
  selected,
  open,
  highlightedStop,
  onSelect,
  onToggle,
  onFocusStop,
  onLocalChange,
  onMoveStop,
  connectors,
  issues,
  headerExtra,
  bodyExtra,
  menuExtra,
  chips,
}: {
  day: ItineraryDay;
  /** The day's stops and bookings as one list, numbered. */
  entries: PlanEntry[];
  cities: CityVM[];
  /** The places a stop of this day can be linked to. */
  places: PickerPlace[];
  /** Where place searches start: the day's city. */
  near: { lat: number; lng: number } | null;
  pinState: (key: string) => PinState;
  otherDays: DayRef[];
  allDays: ItineraryDay[];
  bigTimeShift?: boolean;
  travel?: TravelInfo | null;
  selected: boolean;
  open: boolean;
  highlightedStop: string | null;
  onSelect: () => void;
  onToggle: () => void;
  onFocusStop?: (key: string) => void;
  onLocalChange: (itemId: string, patch: Partial<PlanStop>) => void;
  onMoveStop?: (itemId: string, dayId: string) => void;
  connectors?: Map<string, React.ReactNode>;
  issues?: Map<string, React.ReactNode>;
  headerExtra?: React.ReactNode;
  bodyExtra?: React.ReactNode;
  menuExtra?: React.ReactNode;
  /** Small badges beside the date, shown open or closed ("2 issues"). */
  chips?: React.ReactNode;
}) {
  const tx = useTranslations();
  const items = entries.flatMap((e) => (e.stop ? [e.stop] : []));
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day.id}`, data: { type: "day", dayId: day.id } });
  const [quick, setQuick] = useState("");
  const [title, setTitle] = useState(day.title ?? "");
  const [notes, setNotes] = useState(day.notes ?? "");
  const [notesOpen, setNotesOpen] = useState(Boolean(day.notes));
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const isToday = day.date === todayIso();
  const done = items.filter((i) => i.done).length;
  // The stops' own lengths added up; a day over ten hours of them gets a warning.
  const planned = plannedMinutes(items);
  const preview = quick.trim() ? parseStop(quick) : null;
  const cityName = cities.find((c) => c.id === day.city_id)?.name ?? null;
  const bookingRows = entries.filter((e) => e.booking).length;
  const summary = [travel ? travel.label : cityName, tr("units.stops", { count: entries.length }), planned ? `${formatHours(planned)} planned` : null, bookingRows ? tr("units.bookings", { count: bookingRows }) : null, done ? `${done} done` : null].filter(Boolean).join(" · ");
  const cityValue = travel && day.both_cities ? "both" : (day.city_id ?? "");
  const changeCity = (v: string) => {
    if (v === "both" && travel) return save({ city_id: travel.toId, both_cities: true });
    save(day.both_cities ? { city_id: v || null, both_cities: false } : { city_id: v || null });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setTitle(day.title ?? "");
      setNotes(day.notes ?? "");
    }, 0);
    return () => clearTimeout(t);
  }, [day.title, day.notes]);

  const save = (patch: Parameters<typeof updateDay>[1]) =>
    start(async () => {
      const res = await updateDay(day.id, patch);
      if (!res.ok) toast.error(res.error);
    });

  const submitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quick.trim();
    if (!text) return;
    const parsed = parseStop(text);
    // Auto-link a place whose name appears in the stop.
    const lower = parsed.title.toLowerCase();
    const match = places.find((p) => lower.includes(p.name.toLowerCase()) || p.name.toLowerCase() === lower);
    setQuick("");
    start(async () => {
      const res = await addStop(day.id, { ...parsed, place_id: match?.id ?? null, notes: null });
      if (!res.ok) {
        toast.error(res.error);
        setQuick(text);
      }
      inputRef.current?.focus();
    });
  };

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggle();
  };

  return (
    <article
      id={`day-${day.id}`}
      onClick={onSelect}
      className={cn("relative pl-12 sm:pl-14", "scroll-mt-24")}
      aria-label={tx("itinerary.day.number", { number: day.day_number })}
    >
      <button
        type="button"
        onClick={toggle}
        tabIndex={-1}
        aria-hidden
        className={cn(
          "absolute left-0 top-4 z-10 grid size-10 place-items-center rounded-full border-2 font-display text-base font-semibold transition-colors sm:size-11",
          selected ? "border-accent bg-accent text-white" : isToday ? "border-accent bg-surface text-accent" : "border-border bg-surface text-ink",
        )}
      >
        <span className="num">{day.day_number}</span>
      </button>
      {/* The whole card takes drops, so a stop can be dragged onto a closed day. */}
      <div ref={setNodeRef} className={cn("card p-4 transition-shadow sm:p-5", selected && "ring-2 ring-accent/50", isOver && "ring-2 ring-visited/60")}>
        <header className="flex items-start gap-1.5">
          <button type="button" onClick={toggle} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="eyebrow flex flex-wrap items-center gap-2">
                {day.date ? fmtDate(day.date, "EEEE, dd MMM") : tx("itinerary.day.number", { number: day.day_number })}
                {isToday && <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">{tx("common.todayBadge")}</span>}
                {travel && <TravelDayBadge />}
                {chips}
              </span>
              {!open && title && <span className="mt-0.5 block truncate font-display text-[22px] font-semibold leading-tight">{title}</span>}
              {!open && <span className="mt-1 block truncate text-sm text-muted">{summary}</span>}
            </span>
            <ChevronDown className={cn("mt-1 size-5 shrink-0 text-muted transition-transform", open && "rotate-180")} />
          </button>
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger className="grid size-9 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={tx("itinerary.day.actions")}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onSelect={() => {
                    setNotesOpen(true);
                    if (!open) onToggle();
                  }}
                >
                  <NotebookPen /> {tx("itinerary.day.addNotes")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => start(async () => { const r = await duplicateDay(day.id); if (!r.ok) toast.error(r.error); else toast.success(tx("itinerary.day.duplicated")); })}>
                  <Copy /> {tx("itinerary.day.duplicate")}
                </DropdownMenuItem>
                {menuExtra}
                {allDays.length > 1 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>{tx("itinerary.day.moveTo")}</DropdownMenuLabel>
                    <div className="max-h-48 overflow-y-auto">
                      {allDays
                        .filter((d) => d.id !== day.id)
                        .map((d) => (
                          <DropdownMenuItem key={d.id} onSelect={() => start(async () => { const r = await moveDay(day.id, d.day_number); if (!r.ok) toast.error(r.error); })}>
                            <ArrowRightLeft /> {tx("itinerary.day.number", { number: d.day_number })}
                            {d.date ? ` · ${fmtDate(d.date, "dd MMM")}` : ""}
                          </DropdownMenuItem>
                        ))}
                    </div>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onSelect={async () => {
                    if (!(await confirm({ title: tx("itinerary.day.deleteTitle", { number: day.day_number }), description: items.length ? tx("itinerary.dayCard.itsStopSWillDeleted", { itemsCount: items.length }) : undefined, confirmLabel: tx("itinerary.day.delete") }))) return;
                    start(async () => {
                      const r = await deleteDay(day.id);
                      if (!r.ok) toast.error(r.error);
                    });
                  }}
                >
                  <Trash2 /> {tx("itinerary.day.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {open && (
          <>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => title !== (day.title ?? "") && save({ title })}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                placeholder={tx("itinerary.day.namePlaceholder")}
                aria-label={tx("itinerary.day.titleLabel")}
                className="w-full min-w-0 flex-1 bg-transparent font-display text-[22px] font-semibold leading-tight outline-none placeholder:text-muted/60 focus:underline focus:decoration-accent/50 focus:underline-offset-4"
              />
              <div onClick={(e) => e.stopPropagation()}>
                <NativeSelect value={cityValue} onChange={(e) => changeCity(e.target.value)} aria-label={tx("common.city")} className={cn("[&_[data-slot=select-trigger]]:h-9", travel ? "sm:w-60" : "sm:w-36")}>
                  <option value="">{tx("itinerary.day.noCity")}</option>
                  {travel && <option value="both">{tx("itinerary.day.bothCities", { route: travel.label })}</option>}
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            {travel && <p className="mt-1 text-sm font-medium text-muted" data-testid="travel-route">{travel.label}</p>}
            {headerExtra}

            {planned > LONG_DAY_HOURS * 60 && !issues && (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm text-ink" role="status" data-testid="long-day">
                <Clock className="size-4 shrink-0 text-[#b57a14] dark:text-planned" />
                {formatHours(planned)} planned. That is a long day: move something to another day?
              </p>
            )}

            {bigTimeShift && (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm text-ink">
                <MoonStar className="size-4 shrink-0 text-[#b57a14] dark:text-planned" />
                {tx("itinerary.day.timeShiftTip")}
              </p>
            )}

            {notesOpen && (
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onBlur={() => notes !== (day.notes ?? "") && save({ notes })}
                placeholder={tx("itinerary.day.notesPlaceholder")}
                rows={2}
                className="mt-3 min-h-14 bg-surface-2"
                aria-label={tx("itinerary.day.notesLabel")}
              />
            )}

            {bodyExtra}

            <div className="mt-3 min-h-2">
              <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                <ul className="flex flex-col gap-1">
                  {entries.map((e) =>
                    e.stop ? (
                      <StopRow
                        key={e.key}
                        entry={e as PlanEntry & { stop: PlanStop }}
                        state={pinState(e.key)}
                        places={places}
                        near={near}
                        cityName={cityName}
                        days={otherDays}
                        highlighted={highlightedStop === e.key}
                        onFocusPin={onFocusStop && (() => onFocusStop(e.key))}
                        onChanged={(patch) => onLocalChange(e.stop!.id, patch)}
                        onMoveToDay={onMoveStop && ((to) => onMoveStop(e.stop!.id, to))}
                        connector={connectors?.get(e.key)}
                        issues={issues?.get(e.key)}
                      />
                    ) : (
                      <BookingRow key={e.key} entry={e} state={pinState(e.key)} highlighted={highlightedStop === e.key} onFocusPin={onFocusStop && (() => onFocusStop(e.key))} connector={connectors?.get(e.key)} issues={issues?.get(e.key)} />
                    ),
                  )}
                </ul>
              </SortableContext>
              {!entries.length && <p className="rounded-xl border border-dashed border-border px-3 py-3 text-center text-xs text-muted">{tx("itinerary.day.noStops")}</p>}
            </div>

            <form onSubmit={submitQuick} className="mt-3" onClick={(e) => e.stopPropagation()}>
              <div className="relative">
                <Input
                  ref={inputRef}
                  value={quick}
                  onChange={(e) => setQuick(e.target.value)}
                  placeholder={tx("itinerary.day.addStopPlaceholder")}
                  aria-label={tx("itinerary.day.addStopLabel", { number: day.day_number })}
                  className="h-11 bg-surface-2 pr-10"
                />
                <CornerDownLeft className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              </div>
              {preview && (preview.start_time || preview.type !== "activity") && (
                <p className="mt-1.5 text-xs text-muted">
                  {preview.start_time ? `${preview.start_time}${preview.end_time ? `–${preview.end_time}` : ""} · ` : ""}
                  {preview.type} · “{preview.title}”
                </p>
              )}
            </form>
            {items.length > 0 && (
              <p className="mt-2 text-right text-xs text-muted">
                <span className="num">{done}</span>/{items.length} done
              </p>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** A day folded to one line in the compact view: date, title, city and stops. It still takes a dragged stop. */
export function CompactDayRow({ day, cityName, travel, stops, selected, onSelect, extra }: { day: ItineraryDay; cityName: string | null; travel?: TravelInfo | null; stops: number; selected: boolean; onSelect: () => void; extra?: React.ReactNode }) {
  const t = useTranslations();
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day.id}`, data: { type: "day", dayId: day.id } });
  const isToday = day.date === todayIso();
  return (
    <article id={`day-${day.id}`} className="relative scroll-mt-24 pl-12 sm:pl-14" aria-label={t("itinerary.day.number", { number: day.day_number })}>
      <span
        aria-hidden
        className={cn(
          "absolute left-1 top-1/2 z-10 grid size-8 -translate-y-1/2 place-items-center rounded-full border-2 font-display text-sm font-semibold sm:left-1.5",
          selected ? "border-accent bg-accent text-white" : isToday ? "border-accent bg-surface text-accent" : "border-border bg-surface text-ink",
        )}
      >
        <span className="num">{day.day_number}</span>
      </span>
      <button
        ref={setNodeRef}
        type="button"
        onClick={onSelect}
        aria-expanded={false}
        className={cn(
          "card flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left text-sm transition-shadow hover:ring-1 hover:ring-border sm:gap-3 sm:px-4",
          selected && "ring-2 ring-accent/50",
          isOver && "ring-2 ring-visited/60",
        )}
      >
        <span className="num w-[4.6rem] shrink-0 text-xs font-semibold uppercase text-muted sm:w-[5.5rem] sm:tracking-wide">
          {day.date ? fmtDate(day.date, "EEE dd MMM") : t("itinerary.day.number", { number: day.day_number })}
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className={cn("font-medium", !day.title && "text-muted")}>{day.title || t("itinerary.day.untitled")}</span>
          {(travel?.label ?? cityName) && <span className="text-muted"> · {travel?.label ?? cityName}</span>}
        </span>
        {travel && <TravelDayBadge className="hidden sm:inline-flex" />}
        {extra}
        {isToday && <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">{t("common.todayBadge")}</span>}
        <span className="num shrink-0 text-xs text-muted">{tr("units.stops", { count: stops })}</span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
    </article>
  );
}
