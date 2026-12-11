"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { MoreHorizontal, Plane } from "lucide-react";
import { Cover } from "@/components/common/cover";
import { SampleChip, TripStatusChip } from "@/components/common/status-chip";
import { Hint } from "@/components/ui/hint";
import { fmtRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { TripListItem } from "@/lib/trip-list";
import { cn } from "@/lib/utils";

import { PrepBar } from "./prep-bar";
import { TripMenu, type MenuTrip } from "./trip-menu";

const menuTrip = (t: TripListItem): MenuTrip => ({ id: t.id, title: t.title, dream: t.status === "dreaming", archived: t.archived });

/** Up to five flags and "+N", opening the full list of countries. */
function Flags({ countries, onPhoto, className }: { countries: TripListItem["countries"]; onPhoto?: boolean; className?: string }) {
  const t = useTranslations();
  if (!countries.length) return <span />;
  const more = countries.length - 5;
  return (
    <Hint
      label={t("trips.tripCard.showList", { countries: tr("units.countries", { count: countries.length }) })}
      className={cn("relative z-10 inline-flex h-8 shrink-0 items-center gap-1 text-base", onPhoto && "bg-black/45 px-2 backdrop-blur-md", className)}
      contentClassName="p-0"
      content={
        <ul className="max-h-60 min-w-44 overflow-y-auto overscroll-contain p-3">
          {countries.map((c, i) => (
            <li key={i} className="flex items-center gap-2 py-0.5">
              <span aria-hidden>{c.flag}</span> {c.name}
            </li>
          ))}
        </ul>
      }
    >
      <span className={cn("whitespace-nowrap", onPhoto && "drop-shadow-[0_0_1px_rgb(255_255_255/0.7)]")}>{countries.slice(0, 5).map((c) => c.flag).join("")}</span>
      {more > 0 && <span className={cn("num rounded-full px-1.5 text-xs font-medium", onPhoto ? "text-white" : "bg-surface-2 text-muted ring-1 ring-border")}>+{more}</span>}
    </Hint>
  );
}

function MenuButton({ trip, onPhoto }: { trip: TripListItem; onPhoto?: boolean }) {
  const t = useTranslations();
  return (
    <TripMenu
      trip={menuTrip(trip)}
      trigger={
        <button
          type="button"
          aria-label={t("trips.card.actions", { title: trip.title })}
          className={cn(
            "relative z-10 grid size-8 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent max-md:size-10",
            onPhoto ? "bg-black/45 text-white backdrop-blur-md hover:bg-black/60" : "text-muted hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5",
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>
      }
    />
  );
}

const stretched = "absolute inset-0 rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

export function TripCard({ trip, baseCurrency }: { trip: TripListItem; baseCurrency: string }) {
  const t = useTranslations();
  const facts = [
    trip.dayCount ? tr("units.days", { count: trip.dayCount }) : null,
    tr("units.cities", { count: trip.cityCount }),
    trip.budget ? formatMoney(trip.budget, baseCurrency) : null,
  ].filter(Boolean);
  return (
    <article className="card card-hover group relative flex h-full flex-col overflow-hidden">
      <Cover src={trip.coverUrl} alt="" seed={trip.id} icon={Plane} className="aspect-[4/3]">
        <div className="photo-gradient absolute inset-0" />
        <Link href={`/trips/${trip.id}`} className={stretched} aria-label={t("trips.card.open", { title: trip.title })} />
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <Flags countries={trip.countries} onPhoto />
          <span className="flex items-center gap-1.5">
            {trip.sample ? <SampleChip onPhoto /> : null}
            <TripStatusChip status={trip.status} onPhoto />
            <MenuButton trip={trip} onPhoto />
          </span>
        </div>
        <div className="pointer-events-none absolute inset-x-4 bottom-3.5 text-white">
          {trip.countdown ? <p className="num mb-1 text-xs font-semibold text-white/90">{trip.countdown}</p> : null}
          <h3 className="line-clamp-2 text-[22px] font-semibold leading-tight drop-shadow-sm">{trip.title}</h3>
          <p className="mt-1 text-[13px] text-white/85">{fmtRange(trip.start_date, trip.end_date)}</p>
        </div>
      </Cover>
      <div className="relative flex flex-1 flex-col gap-2 border-t border-border px-4 py-3 text-sm">
        <Link href={`/trips/${trip.id}`} className="absolute inset-0" tabIndex={-1} aria-hidden />
        <p className="num text-muted">{facts.join(" · ")}</p>
        {trip.prep ? <PrepBar prep={trip.prep} className="relative z-10 w-full" /> : null}
      </div>
    </article>
  );
}

/** One compact line per trip for the list view. */
export function TripRow({ trip, baseCurrency }: { trip: TripListItem; baseCurrency: string }) {
  const t = useTranslations();
  return (
    <li className="relative flex items-center gap-3 px-3 py-2.5 hover:bg-ink/[0.03] sm:px-4 dark:hover:bg-white/[0.03]">
      <Link href={`/trips/${trip.id}`} className={stretched} aria-label={t("trips.card.open", { title: trip.title })} />
      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_13.5rem_5rem_6rem_9rem_7rem] lg:items-center">
        <span className="truncate font-medium">{trip.title}</span>
        <Flags countries={trip.countries} className="h-6 justify-self-start max-lg:hidden" />
        <span className="num truncate text-sm text-muted">{fmtRange(trip.start_date, trip.end_date)}</span>
        <span className="num text-sm text-muted max-lg:hidden">{trip.dayCount ? tr("units.days", { count: trip.dayCount }) : "—"}</span>
        <span className="num text-sm text-muted max-lg:hidden">{tr("units.countries", { count: trip.countries.length })}</span>
        <span className="max-lg:hidden">{trip.prep ? <PrepBar prep={trip.prep} className="relative z-10 w-full" /> : <span className="text-sm text-muted">—</span>}</span>
        <span className="num truncate text-right text-sm max-lg:hidden">{trip.budget ? formatMoney(trip.budget, baseCurrency) : "—"}</span>
        {/* Narrow screens carry the same facts on a second line. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted lg:hidden">
          <Flags countries={trip.countries} className="h-6" />
          <span className="num">
            {[trip.dayCount ? tr("units.days", { count: trip.dayCount }) : null, tr("units.countries", { count: trip.countries.length }), trip.budget ? formatMoney(trip.budget, baseCurrency) : null].filter(Boolean).join(" · ")}
          </span>
          {trip.prep ? <PrepBar prep={trip.prep} className="relative z-10" /> : null}
        </div>
      </div>
      <MenuButton trip={trip} />
    </li>
  );
}
