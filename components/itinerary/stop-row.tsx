"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowRightLeft, BadgeCheck, GripVertical, Link2, Lock, MapPin, MapPinOff, MapPinPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createPlaceFromStop, deleteStop, locateStop, toggleStop, updateStop } from "@/actions/itinerary";
import { ITEM_KIND_META } from "@/lib/item-icons";
import { durationLabel, fromMinutes, toMinutes, type PlanEntry, type PlanStop } from "@/lib/day-plan";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requestCover } from "@/hooks/use-auto-cover";
import { Checkbox } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PlacePicker, type PickerPlace, type Pick } from "./place-picker";
import { StopForm } from "./stop-form";

/** How a row stands on the day map: pinned, no location at all, or still being looked up. */
export type PinState = "pinned" | "none" | "pending";

const INTERACTIVE = "button, a, input, textarea, select, label, [role=checkbox], [role=menu], [data-radix-popper-content-wrapper]";

const BADGE_LABEL = { get confirmed() { return tr("itinerary.stop.badgeConfirmed"); }, get booked() { return tr("itinerary.stop.badgeBooked"); }, get pending() { return tr("itinerary.stop.badgePending"); } } as const;

/** "10:00–12:00 · 2 h", "10:00", or nothing. */
export function timeBlock(start: string | null, end: string | null): string {
  if (!start) return end ? tr("places.until", { time: end }) : "";
  if (!end) return start;
  const d = toMinutes(end) - toMinutes(start);
  return d > 0 ? `${start}–${end} · ${durationLabel(d)}` : `${start}–${end}`;
}

/** The numbered marker of a row: its kind's colour when it is on the map, an outline with "no location" when not. */
export function NumberPin({ number, color, state, onClick, label }: { number: number; color: string; state: PinState; onClick?: () => void; label: string }) {
  const t = useTranslations();
  const pinned = state === "pinned";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={label}
      title={pinned ? t("itinerary.stop.showOnMap") : state === "none" ? t("itinerary.stop.noLocation") : undefined}
      className={cn(
        "num grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums transition-transform",
        pinned ? "text-white ring-2 ring-surface hover:scale-110" : "border border-dashed border-muted/60 bg-surface text-muted",
      )}
      style={pinned ? { background: color } : undefined}
    >
      {number}
    </button>
  );
}

export function StopRow({
  entry,
  state,
  places,
  near,
  cityName,
  days,
  highlighted,
  onFocusPin,
  onChanged,
  onMoveToDay,
  issues,
  connector,
}: {
  entry: PlanEntry & { stop: PlanStop };
  state: PinState;
  places: PickerPlace[];
  near: { lat: number; lng: number } | null;
  cityName: string | null;
  /** Other days of the plan, for "Move to day…". */
  days?: { id: string; label: string; date: string | null }[];
  highlighted?: boolean;
  onFocusPin?: () => void;
  onChanged?: (patch: Partial<PlanStop>) => void;
  onMoveToDay?: (dayId: string) => void;
  /** Warnings shown under the row (overlaps, too little time, closed). */
  issues?: ReactNode;
  /** The way here from the row before, drawn above the row. */
  connector?: ReactNode;
}) {
  const t = useTranslations();
  const item = entry.stop;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, data: { type: "stop", dayId: item.day_id } });
  const [editing, setEditing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const meta = ITEM_KIND_META[entry.kind];
  const place = entry.place;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.failed"));
      if (success) toast.success(success);
    });

  const locate = (p: Pick) => {
    if (p.kind === "none") return;
    start(async () => {
      const res = p.kind === "place" ? await updateStop(item.id, { place_id: p.place.id }) : await locateStop(item.id, p.poi);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("itinerary.stop.located", { name: p.kind === "place" ? p.place.name : p.poi.name }));
    });
  };

  const useBookingTime = () => {
    const to = entry.bookingTime!;
    const shift = item.start_time ? toMinutes(to) - toMinutes(item.start_time) : 0;
    const end = item.end_time ? fromMinutes(toMinutes(item.end_time) + shift) : null;
    onChanged?.({ start_time: to, end_time: end });
    run(() => updateStop(item.id, { start_time: to, end_time: end }), tr("itinerary.stop.movedToTime", { time: to }));
  };
  const keepTime = () =>
    start(async () => {
      const res = await updateStop(item.id, {}, { keep_time: true });
      if (!res.ok) return void toast.error(res.error);
      if (res.data.needsMigration) toast.warning(res.data.needsMigration);
      else onChanged?.({ keep_time: true });
    });

  if (editing) {
    return (
      <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="rounded-xl bg-surface-2 p-3 ring-1 ring-accent/40">
        <StopForm stop={item} places={places} near={near} cityName={cityName} onDone={() => setEditing(false)} onLocal={onChanged} />
      </li>
    );
  }

  const when = timeBlock(entry.start, entry.end);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && "relative z-20")}>
      {connector}
      <div
        id={`stop-${item.id}`}
        // Clicking the row anywhere but its controls finds the stop on the map.
        onClick={state === "pinned" && onFocusPin ? (e) => !(e.target as HTMLElement).closest(INTERACTIVE) && onFocusPin() : undefined}
        className={cn(
          "group flex scroll-mt-28 scroll-mb-6 items-start gap-2 rounded-xl bg-surface px-1.5 py-1.5 ring-1 ring-transparent transition-shadow",
          !highlighted && "hover:ring-border",
          state === "pinned" && onFocusPin && "cursor-pointer",
          isDragging && "shadow-lift ring-accent/40",
          highlighted && "ring-2 ring-accent",
        )}
      >
        <button type="button" className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted opacity-60 hover:bg-ink/5 group-hover:opacity-100 active:cursor-grabbing max-md:opacity-100" aria-label={t("itinerary.stop.drag", { title: entry.title })} {...attributes} {...listeners}>
          <GripVertical className="size-4" />
        </button>
        <span className="pt-1.5">
          <Checkbox
            checked={item.done}
            aria-label={item.done ? t("itinerary.stop.markNotDone") : t("itinerary.stop.markDone")}
            onCheckedChange={(v) => {
              onChanged?.({ done: Boolean(v) });
              run(() => toggleStop(item.id, Boolean(v)));
            }}
          />
        </span>
        <div className="min-w-0 flex-1 py-1">
          <div className="flex items-start gap-2">
            <NumberPin number={entry.number} color={meta.color} state={state} onClick={state === "pinned" ? onFocusPin : undefined} label={state === "pinned" ? t("itinerary.stop.showOnMapNumbered", { title: entry.title, number: entry.number }) : t("itinerary.stop.numberNoLocation", { number: entry.number })} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                {when && <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">{when}</span>}
                <button type="button" onClick={() => setEditing(true)} className={cn("min-w-0 text-start text-sm font-medium leading-snug hover:text-accent", item.done && "text-muted line-through")}>
                  {entry.title}
                </button>
              </div>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 ps-8">
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-[11px] font-medium text-muted ring-1 ring-border">
              <meta.icon className="size-3" style={{ color: meta.color }} /> {meta.label}
              {entry.custom && <span className="rounded-full bg-ink/5 px-1 text-[10px] uppercase tracking-wide" title={t("itinerary.stop.customHint")}>{t("itinerary.stop.custom")}</span>}
            </span>
            {entry.badge && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-visited-soft px-2 text-[11px] font-medium text-ink">
                <BadgeCheck className="size-3 text-visited" /> {BADGE_LABEL[entry.badge]}
              </span>
            )}
            {entry.booking?.confirmation_no && <span className="text-[11px] tabular-nums text-muted">#{entry.booking.confirmation_no}</span>}
            {item.fixed_time && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-[11px] text-muted ring-1 ring-border" title={t("itinerary.stop.fixedHint")}>
                <Lock className="size-3" /> {t("itinerary.stop.fixed")}
              </span>
            )}
            {place && (
              <Link href={`/places?open=${place.id}`} className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-accent-soft px-2 text-[11px] font-medium text-ink">
                <MapPin className="size-3 shrink-0 text-accent" /> <span className="truncate">{place.name}</span>
              </Link>
            )}
            {state === "none" && (
              <PlacePicker
                places={places}
                near={near}
                cityName={cityName}
                onPick={locate}
                allowNone={false}
                open={locating}
                onOpenChange={setLocating}
                trigger={
                  <button type="button" disabled={pending} className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-border px-2 text-[11px] font-medium text-muted hover:border-ink/30 hover:text-ink">
                    <MapPinOff className="size-3" /> {t("itinerary.stop.noLocationAdd")}
                  </button>
                }
              />
            )}
            {item.notes && <span className="min-w-0 truncate text-xs text-muted">{item.notes}</span>}
          </div>
          {entry.timeMismatch && entry.bookingTime && (
            <div className="mt-1.5 ms-8 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-planned-soft px-2 py-1 text-xs" role="status">
              <AlertTriangle className="size-3.5 shrink-0 text-[#b57a14] dark:text-planned" />
              <span>{t("itinerary.stop.bookingSays", { time: entry.bookingTime })}</span>
              <button type="button" onClick={useBookingTime} disabled={pending} className="font-medium text-accent hover:underline">
                {t("itinerary.stop.useBookingTime")}
              </button>
              <span className="text-muted">/</span>
              <button type="button" onClick={keepTime} disabled={pending} className="font-medium text-accent hover:underline">
                {t("itinerary.stop.keepTime", { time: entry.start ?? "" })}
              </button>
            </div>
          )}
          {issues}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger className="grid size-8 shrink-0 place-items-center rounded-lg text-muted opacity-60 hover:bg-ink/5 group-hover:opacity-100 max-md:opacity-100" aria-label={t("itinerary.stop.actions")}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <Pencil /> {t("itinerary.stop.edit")}
            </DropdownMenuItem>
            {state !== "pinned" && (
              <DropdownMenuItem onSelect={() => setTimeout(() => setLocating(true), 0)}>
                <MapPinPlus /> {t("itinerary.stop.addLocation")}
              </DropdownMenuItem>
            )}
            {!item.place_id ? (
              <DropdownMenuItem
                onSelect={() =>
                  start(async () => {
                    const res = await createPlaceFromStop(item.id);
                    if (!res.ok) return void toast.error(res.error);
                    toast.success(t("itinerary.stop.placeCreated", { title: item.title, city: res.data.cityName }));
                    void requestCover("place", res.data.placeId);
                  })
                }
              >
                <MapPinPlus /> {t("itinerary.stop.createPlace")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => run(() => updateStop(item.id, { place_id: null }), t("itinerary.stop.unlinked"))}>
                <Link2 /> {t("itinerary.stop.unlink")}
              </DropdownMenuItem>
            )}
            {days && days.length > 0 && onMoveToDay && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{t("itinerary.stop.moveToDay")}</DropdownMenuLabel>
                <div className="max-h-48 overflow-y-auto">
                  {days.map((d) => (
                    <DropdownMenuItem key={d.id} onSelect={() => onMoveToDay(d.id)}>
                      <ArrowRightLeft /> {d.label}
                      {d.date ? <span className="text-muted"> · {fmtDate(d.date, "EEE dd MMM")}</span> : null}
                    </DropdownMenuItem>
                  ))}
                </div>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={async () => (await confirm({ title: t("itinerary.stop.deleteTitle", { title: item.title }), confirmLabel: t("itinerary.stop.delete") })) && run(() => deleteStop(item.id), t("itinerary.stop.removed"))}>
              <Trash2 /> {t("itinerary.stop.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** A booking that no stop describes: shown in its place on the day, locked, with its details. */
export function BookingRow({ entry, state, highlighted, onFocusPin, connector, issues }: { entry: PlanEntry; state: PinState; highlighted?: boolean; onFocusPin?: () => void; connector?: ReactNode; issues?: ReactNode }) {
  const t = useTranslations();
  const meta = ITEM_KIND_META[entry.kind];
  const when = timeBlock(entry.start, entry.end);
  return (
    <li>
      {connector}
      <div
        id={`stop-${entry.key}`}
        onClick={state === "pinned" && onFocusPin ? (e) => !(e.target as HTMLElement).closest(INTERACTIVE) && onFocusPin() : undefined}
        className={cn("flex scroll-mt-28 items-start gap-2 rounded-xl bg-wishlist-soft px-1.5 py-1.5 ring-1 ring-transparent", state === "pinned" && onFocusPin && "cursor-pointer", highlighted && "ring-2 ring-accent")}
      >
        <span className="grid size-8 shrink-0 place-items-center text-muted" title={t("itinerary.stop.fromBookings")}>
          <Lock className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 py-1">
          <div className="flex items-start gap-2">
            <NumberPin number={entry.number} color={meta.color} state={state} onClick={state === "pinned" ? onFocusPin : undefined} label={state === "pinned" ? t("itinerary.stop.showOnMapNumbered", { title: entry.title, number: entry.number }) : t("itinerary.stop.numberNoLocation", { number: entry.number })} />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              {when && <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">{when}</span>}
              <Link href={`/bookings?open=${entry.booking!.id}`} className="min-w-0 text-start text-sm font-medium leading-snug hover:text-accent">
                {entry.title}
              </Link>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 ps-8">
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface px-2 text-[11px] font-medium text-muted ring-1 ring-border">
              <meta.icon className="size-3" style={{ color: meta.color }} /> {meta.label}
            </span>
            {entry.badge && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-visited-soft px-2 text-[11px] font-medium text-ink">
                <BadgeCheck className="size-3 text-visited" /> {BADGE_LABEL[entry.badge]}
              </span>
            )}
            {entry.booking?.confirmation_no && <span className="text-[11px] tabular-nums text-muted">#{entry.booking.confirmation_no}</span>}
            {state === "none" && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-border px-2 text-[11px] text-muted">
                <MapPinOff className="size-3" /> {t("itinerary.stop.noLocation")}
              </span>
            )}
          </div>
          {issues}
        </div>
      </div>
    </li>
  );
}
