"use client";
import { useTranslations } from "next-intl";
import { Check, Heart, Ticket } from "lucide-react";
import type { PlaceVM } from "@/lib/data";
import type { CostParts } from "@/lib/place-money";
import { scheduleLabel, type PlaceDayRef } from "@/lib/place-status";
import type { DayOption } from "@/lib/city-page";
import type { PlaceCategory, PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Cover } from "@/components/common/cover";
import { FlagChip } from "@/components/common/flag";
import { PlaceStatusChip } from "@/components/common/status-chip";
import { AddToDayMenu } from "@/components/cities/add-to-day";
import { CostText, QuickRate } from "./place-bits";
import { MarkVisitedButton } from "./place-row";

export type CardSize = "m" | "s";

export type PlaceCardProps = {
  place: PlaceVM;
  cost: CostParts | null;
  size: CardSize;
  days: PlaceDayRef[];
  /** The days this place can be added to (its city's). */
  dayChoices: DayOption[];
  onAddToDay: (dayId: string) => void;
  selectMode: boolean;
  selected: boolean;
  /** Click on the card: opens it, or selects it in select mode. The event says whether shift or ctrl was held. */
  onActivate: (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => void;
  onToggleMustSee?: () => void;
};

/** "Ticket not booked": a ticket is needed and none is booked yet. */
export const ticketOpen = (p: Pick<PlaceVM, "ticket_needed" | "ticket_booked">) => Boolean(p.ticket_needed && !p.ticket_booked);

/** One card of the Cards view, in two sizes: M (photo, status, footer) and S (small photo, title, city, schedule). */
export function PlaceCard({ place: p, cost, size, days, dayChoices, onAddToDay, selectMode, selected, onActivate, onToggleMustSee }: PlaceCardProps) {
  const t = useTranslations();
  const m = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
  const schedule = scheduleLabel(days);
  const small = size === "s";
  const scheduleLine = schedule ? (
    <span className="num truncate">{schedule}</span>
  ) : (
    <span className="flex items-center gap-1 text-muted">
      {t("places.card.unscheduled")}
      {dayChoices.length > 0 && <AddToDayMenu days={dayChoices} onPick={onAddToDay} className="size-7 max-md:size-9" />}
    </span>
  );
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selectMode ? selected : undefined}
      onClick={(e) => onActivate(e)}
      onKeyDown={(e) => e.key === "Enter" && onActivate(e)}
      className={cn("card card-hover relative block cursor-pointer overflow-hidden text-left", selected && "ring-2 ring-accent")}
    >
      {selectMode && (
        <span className={cn("absolute left-2.5 top-2.5 z-10 grid size-6 place-items-center rounded-full border-2 border-white shadow", selected ? "bg-accent text-white" : "bg-black/40 text-transparent")} aria-hidden>
          <Check className="size-3.5" />
        </span>
      )}
      <Cover src={p.cover_url} alt={p.name} seed={p.id} icon={m.icon} className={small ? "aspect-[3/2]" : "aspect-[4/3]"}>
        <div className="photo-gradient absolute inset-0" />
        {!small && (
          <div className={cn("absolute inset-x-3 top-3 flex items-start justify-between", selectMode && "pl-8")}>
            {p.country_code ? <FlagChip code={p.country_code} size="sm" onPhoto /> : <span />}
            <PlaceStatusChip status={p.status as PlaceStatus} onPhoto size="sm" />
          </div>
        )}
        {small && p.must_see && <Heart className="absolute right-2 top-2 size-4 fill-accent text-accent drop-shadow" aria-label={t("places.dialog.mustSee")} />}
        <div className={cn("absolute text-white", small ? "inset-x-2.5 bottom-2" : "inset-x-3.5 bottom-3")}>
          {!small && (
            <p className="flex items-center gap-1.5 text-xs text-white/85">
              <m.icon className="size-3.5" /> {m.label} · {p.city_name}
            </p>
          )}
          <h3 className={cn("line-clamp-2 font-semibold leading-tight", small ? "text-sm" : "text-lg")}>{p.name}</h3>
        </div>
      </Cover>
      {small ? (
        <div className="flex flex-col gap-0.5 px-2.5 py-2 text-xs">
          <span className="truncate text-muted">{p.city_name}</span>
          {scheduleLine}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            {scheduleLine}
            <MarkVisitedButton place={p} className="size-8" />
          </div>
          <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <CostText parts={cost} />
            {ticketOpen(p) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium text-ink" data-testid="ticket-chip">
                <Ticket className="size-3" /> {t("places.card.ticketNotBooked")}
              </span>
            )}
            {onToggleMustSee && (
              <button
                type="button"
                aria-pressed={Boolean(p.must_see)}
                aria-label={p.must_see ? t("places.card.removeMustSee") : t("places.card.markMustSee")}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMustSee();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                className="grid size-7 place-items-center rounded-full hover:bg-ink/5"
              >
                <Heart className={cn("size-4", p.must_see ? "fill-accent text-accent" : "text-muted")} />
              </button>
            )}
            <QuickRate place={p} />
          </div>
        </div>
      )}
    </div>
  );
}
