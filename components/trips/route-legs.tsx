"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { CircleCheck, CircleDashed, Clock3, Home } from "lucide-react";
import { JetLagChip } from "@/components/route/jetlag-chip";
import { TransportChip } from "@/components/route/transport-chip";
import { useWorkspace } from "@/components/shell/workspace";
import { fmtRangeCompact } from "@/lib/dates";
import type { CityStop, LegLine } from "@/lib/route-view";
import { BOOKING_TYPES } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Booked, pending or not booked. "Not booked" opens a booking already filled in for this leg. */
export function BookingState({ leg, tripId, quiet, className }: { leg: LegLine; tripId: string; quiet?: boolean; className?: string }) {
  const t = useTranslations();
  const ws = useWorkspace();
  // Walking and cycling need no booking.
  if (leg.mode === "walk" || leg.mode === "bike") return null;
  const base = cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full text-[11px] font-medium", quiet ? "h-5" : "h-6 px-2", className);
  if (leg.booking === "booked") {
    return (
      <span className={cn(base, "text-visited", !quiet && "bg-visited-soft")}>
        <CircleCheck className="size-3.5" /> {t("enums.bookingStatus.booked")}
      </span>
    );
  }
  if (leg.booking === "pending") {
    return (
      <span className={cn(base, "text-ink", !quiet && "bg-planned-soft")}>
        <Clock3 className="size-3.5" /> {t("enums.bookingStatus.pending")}
      </span>
    );
  }
  const type = (BOOKING_TYPES as readonly string[]).includes(leg.mode ?? "") ? leg.mode! : "flight";
  return (
    <button
      type="button"
      onClick={() =>
        ws.openQuickAdd({
          kind: "booking",
          tripId,
          draft: { trip_id: tripId, type, title: `${leg.fromName} → ${leg.toName}`, from_label: leg.fromName, to_label: leg.toName, ...(leg.date ? { start_at: `${leg.date}T09:00` } : {}), ...(leg.toCountryId && !leg.toHome ? { trip_country_id: leg.toCountryId } : {}) },
        })
      }
      className={cn(base, "text-muted hover:text-ink", !quiet && "border border-dashed border-border")}
      aria-label={t("trips.route.legNotBooked", { from: leg.fromName, to: leg.toName })}
    >
      <CircleDashed className="size-3.5" /> {t("enums.bookingStatus.notBooked")}
    </button>
  );
}

/** The line above a stop: how to get there, whether it is booked, and the jet lag. */
export function LegRow({ leg, tripId, className }: { leg: LegLine; tripId: string; className?: string }) {
  const t = useTranslations();
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 py-1.5", className)}>
      {leg.fromHome && <span className="text-[11px] text-muted">{t("trips.route.from", { place: leg.fromName })}</span>}
      <TransportChip mode={leg.mode} note={leg.note} owner={leg.owner} toName={leg.toName} />
      <BookingState leg={leg} tripId={tripId} />
      <JetLagChip jetlag={leg.jetlag} from={leg.fromName} />
    </div>
  );
}

/** The cities of one country, with the way between them. */
export function CityLegs({ cities, tripId, id }: { cities: CityStop[]; tripId: string; id: string }) {
  const t = useTranslations();
  return (
    <ol id={id} className="ms-6 mt-1 flex flex-col border-s-2 border-border ps-4">
      {cities.map((city) => (
        <li key={city.id} className="flex flex-col">
          {city.leg && <LegRow leg={city.leg} tripId={tripId} />}
          <Link href={`/cities/${city.id}`} className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-1 hover:bg-ink/[0.04] dark:hover:bg-white/[0.04]">
            <span className="min-w-0 truncate text-sm font-medium">{city.name}</span>
            <span className="num shrink-0 text-xs text-muted">
              {[fmtRangeCompact(city.arrive, city.depart), city.nights != null ? tr("units.nights", { count: city.nights }) : null].filter(Boolean).join(" · ") || t("common.noDates")}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** The last line of the route: the way back. */
export function ReturnLeg({ leg, tripId, className }: { leg: LegLine; tripId: string; className?: string }) {
  const t = useTranslations();
  return (
    <div className={cn("flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5", className)}>
      <Home className="size-4 shrink-0 text-muted" />
      <span className="min-w-0 truncate text-sm font-medium">{t("trips.route.returnTo", { place: leg.toName })}</span>
      <span className="ms-auto flex items-center gap-1.5">
        <TransportChip mode={leg.mode} />
        <BookingState leg={leg} tripId={tripId} />
      </span>
    </div>
  );
}
