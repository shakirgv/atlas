"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import Link from "next/link";
import { useDroppable } from "@dnd-kit/core";
import { ArrowRight, CalendarDays, CalendarPlus, Route } from "lucide-react";
import { fmtDate } from "@/lib/dates";
import type { NextStop, StayDayRow } from "@/lib/city-page";
import { cn } from "@/lib/utils";
import { SectionTitle } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";

/** Rows shown before "Show all N days". */
const PREVIEW = 5;

const dayHref = (countryId: string, dayId: string) => `/itinerary?country=${countryId}&day=${dayId}`;

/** The chip of a travel day: a date shared with the next or the previous city, naming both. */
export function TravelDayChip({ cityName, travel, className }: { cityName: string; travel: NonNullable<StayDayRow["travel"]>; className?: string }) {
  const t = useTranslations();
  const route = travel.direction === "leaving" ? `${cityName} → ${travel.other}` : `${travel.other} → ${cityName}`;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium text-ink", className)} title={t("cities.detail.travelDayTitle", { route })} data-testid="travel-day-chip">
      <Route className="size-3 shrink-0 text-planned" />
      <span className="shrink-0">{t("cities.detail.travelDay")}</span>
      <span className="truncate text-muted">· {route}</span>
    </span>
  );
}

function DayRow({ row, cityName, countryId, canDrop }: { row: StayDayRow; cityName: string; countryId: string; canDrop: boolean }) {
  const t = useTranslations();
  const { setNodeRef, isOver } = useDroppable({ id: row.day ? `day:${row.day.id}` : `empty:${row.date}`, disabled: !row.day || !canDrop, data: { dayId: row.day?.id } });
  const { day } = row;
  const body = (
    <>
      <span className={cn("num grid size-10 shrink-0 place-items-center rounded-xl font-display text-lg font-semibold ring-1 ring-border", day ? "bg-surface-2" : "bg-transparent text-muted")}>{day ? day.day_number : "–"}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("truncate text-sm font-medium", !day && "text-muted")}>{day ? (day.title ?? t("cities.detail.untitledDay")) : t("cities.detail.notPlannedYet")}</span>
        <span className="truncate text-xs text-muted">
          {row.date ? fmtDate(row.date, "EEE, d MMM") : t("cities.detail.noDate")} · {tr("units.stops", { count: row.stops })}
        </span>
        {row.travel && <TravelDayChip cityName={cityName} travel={row.travel} className="self-start" />}
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted" />
    </>
  );
  return (
    <li ref={setNodeRef} className={cn("rounded-xl transition-shadow", isOver && "bg-accent-soft ring-2 ring-accent")} data-testid="day-row" data-day-id={day?.id}>
      {day ? (
        <Link href={dayHref(day.trip_country_id, day.id)} className="flex items-center gap-3 rounded-xl p-2 hover:bg-ink/[0.04]">
          {body}
        </Link>
      ) : (
        <Link href={`/itinerary?country=${countryId}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-ink/[0.04]" aria-label={t("cities.detail.dayNotPlanned", { date: row.date ? fmtDate(row.date, "EEE, d MMM") : "This day" })}>
          {body}
        </Link>
      )}
    </li>
  );
}

/**
 * Every day of the stay, travel days included. Shows five and folds the rest behind "Show all N days".
 * Each day is a drop target for a place dragged out of the Places list.
 */
export function CityDaysCard({ rows, cityName, countryId, next, canDrop }: { rows: StayDayRow[]; cityName: string; countryId: string; next: (NextStop & { label: string }) | null; canDrop: boolean }) {
  const t = useTranslations();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, PREVIEW);
  const hidden = rows.length - PREVIEW;
  return (
    <section className="card p-5" aria-labelledby="days-title" data-testid="days-card">
      <SectionTitle>
        <span id="days-title" className="flex items-center gap-2">
          <CalendarDays className="size-5 text-accent" /> {t("cities.detail.daysHere")}
        </span>
      </SectionTitle>
      {rows.length ? (
        <>
          <ol className="flex flex-col gap-1">
            {shown.map((r) => (
              <DayRow key={r.date ?? r.day!.id} row={r} cityName={cityName} countryId={countryId} canDrop={canDrop} />
            ))}
          </ol>
          {hidden > 0 && (
            <Button variant="ghost" size="sm" className="mt-2 w-full" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? t("cities.detail.showFewerDays") : t("cities.detail.daysHereCount", { count: rows.length })}
            </Button>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">
          {t.rich("cities.detail.noDays", {
            city: cityName,
            link: (c) => (
              <Link href={`/itinerary?country=${countryId}`} className="font-medium text-accent">
                {c}
              </Link>
            ),
          })}
        </p>
      )}
      {next && (
        <p className="mt-3 text-sm">
          <Link href={dayHref(next.tripCountryId, next.dayId)} className="inline-flex flex-wrap items-center gap-x-1 font-medium text-accent">
            {t("cities.detail.next", { stop: next.label })} <ArrowRight className="size-3.5" />
          </Link>
        </p>
      )}
      {canDrop && rows.some((r) => r.day) && (
        <p className="mt-3 hidden items-center gap-1.5 text-xs text-muted lg:flex">
          <CalendarPlus className="size-3.5" /> {t("cities.detail.dragHint")}
        </p>
      )}
    </section>
  );
}
