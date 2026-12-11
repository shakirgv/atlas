"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Star, Wallet } from "lucide-react";
import { toast } from "sonner";
import { confirmVisit, setPlaceRating } from "@/actions/places";
import { fmtDate } from "@/lib/dates";
import type { CostParts } from "@/lib/place-money";
import type { PlaceDayRef } from "@/lib/place-status";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** "₹600 · ≈ AZN 12". The equivalent is left out when there is no rate. */
export function CostText({ parts, className, icon }: { parts: CostParts | null; className?: string; icon?: boolean }) {
  if (!parts) return null;
  return (
    <span className={cn("num inline-flex items-center gap-1", className)} data-testid="place-cost">
      {icon && <Wallet className="size-3.5 shrink-0" />}
      {parts.original}
      {parts.base && <span className="text-muted"> · {parts.base}</span>}
    </span>
  );
}

/** Five stars that set the rating; the same star again clears it. Only offered once a place is Visited. */
export function RatingStars({ value, onChange, size = "md", disabled }: { value: number | null; onChange: (n: number | null) => void; size?: "sm" | "md"; disabled?: boolean }) {
  const t = useTranslations();
  return (
    <div className="flex items-center gap-0.5" role="radiogroup" aria-label={t("places.table.rating")}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          disabled={disabled}
          onClick={() => onChange(value === n ? null : n)}
          className={cn("grid place-items-center rounded-lg hover:bg-ink/5 disabled:opacity-60", size === "sm" ? "size-8" : "size-9")}
        >
          <Star className={cn(size === "sm" ? "size-4" : "size-5", (value ?? 0) >= n ? "fill-planned text-planned" : "text-border")} />
        </button>
      ))}
    </div>
  );
}

/** The card's rating: stars once visited, and a popover to rate in one tap. Nothing at all before a visit. */
export function QuickRate({ place }: { place: { id: string; status: string; rating: number | null } }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  if (place.status !== "visited") return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label={place.rating ? t("places.ratedChange", { rating: place.rating }) : t("places.rateIt")}
          className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-sm text-muted hover:bg-ink/5 hover:text-ink"
        >
          <Star className={cn("size-3.5", place.rating ? "fill-planned text-planned" : "")} />
          {place.rating ? <span className="num">{place.rating}</span> : <span>{t("places.rateIt")}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2" onClick={(e) => e.stopPropagation()}>
        <RatingStars
          value={place.rating}
          disabled={pending}
          onChange={(n) =>
            start(async () => {
              const res = await setPlaceRating(place.id, n);
              if (!res.ok) return void toast.error(res.error);
              setOpen(false);
            })
          }
        />
      </PopoverContent>
    </Popover>
  );
}

const SKIP_KEY = "atlas:visit-skipped";
const skipped = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(SKIP_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
export const visitSkipKey = (placeId: string, dayId: string) => `${placeId}:${dayId}`;
export const isVisitSkipped = (placeId: string, dayId: string) => typeof window !== "undefined" && skipped().includes(visitSkipKey(placeId, dayId));

/** "Did you visit Red Square? Yes / No / Skip", for a planned day that has passed. */
export function VisitPrompt({ place, day, className, onDone }: { place: { id: string; name: string }; day: Pick<PlaceDayRef, "dayId" | "dayNumber" | "date">; className?: string; onDone?: () => void }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [hidden, setHidden] = useState(() => isVisitSkipped(place.id, day.dayId));
  if (hidden) return null;
  const answer = (visited: boolean) =>
    start(async () => {
      const res = await confirmVisit(place.id, visited);
      if (!res.ok) return void toast.error(res.error);
      toast.success(visited ? t("places.markedVisited", { name: place.name }) : t("places.visitPrompt.backToWant", { name: place.name }));
      setHidden(true);
      onDone?.();
    });
  const skip = () => {
    try {
      window.localStorage.setItem(SKIP_KEY, JSON.stringify([...skipped(), visitSkipKey(place.id, day.dayId)].slice(-200)));
    } catch {
      // Without storage the prompt simply comes back on the next visit.
    }
    setHidden(true);
  };
  return (
    <div className={cn("flex flex-col gap-2 rounded-xl border border-planned/40 bg-planned-soft p-3", className)} role="group" aria-label={t("places.visitPrompt.question", { name: place.name })} data-testid="visit-prompt">
      <p className="text-sm font-medium">
        {t("places.visitPrompt.question", { name: place.name })}
        <span className="block text-xs font-normal text-muted">
          {t("places.visitPrompt.plannedFor", { day: day.dayNumber })}
          {day.date ? ` · ${fmtDate(day.date, "EEE d MMM")}` : ""}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => answer(true)}>
          {t("places.visitPrompt.yes")}
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => answer(false)}>
          {t("places.visitPrompt.no")}
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={skip}>
          {t("places.visitPrompt.skip")}
        </Button>
      </div>
    </div>
  );
}


