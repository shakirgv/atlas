import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { ArrowRight, BedDouble, Building2, CalendarDays, MapPin, Wallet } from "lucide-react";
import { FlagChip } from "@/components/common/flag";
import { PhotoCard } from "@/components/common/photo-card";
import { GeoStatusChip } from "@/components/common/status-chip";
import { durationLabel, fmtRange } from "@/lib/dates";
import type { CityVM, CountryVM } from "@/lib/data";
import { cn } from "@/lib/utils";

import type { CountryCardStats } from "@/lib/country-list";
import { formatMoney } from "@/lib/money";
import { Progress } from "@/components/ui/misc";
import { daysNightsText } from "@/lib/stay";
import { ITEM_KIND_META, type ItemKind } from "@/lib/item-icons";
import type { CityCardInfo } from "@/lib/city-list";

type CountryCardData = Pick<CountryVM, "id" | "name" | "code" | "flag" | "display" | "cover_url" | "arrive_date" | "depart_date" | "trip_title">;

/** The rich footer the Countries list shows: counts, budget against the cap, entry and prep. */
export type CountryCardExtra = { stats?: CountryCardStats; currency: string; tripCount?: number; statusClassName?: string };

export function CountryCard({ c, cityCount, dayCount, showTrip, extra }: { c: CountryCardData; cityCount: number; dayCount: number; showTrip?: boolean; extra?: CountryCardExtra }) {
  const t = useTranslations();
  const s = extra?.stats;
  const trips = extra?.tripCount ?? 1;
  const tripLabel = trips > 1 ? `in ${trips} trips` : showTrip ? c.trip_title : null;
  return (
    <PhotoCard
      href={`/countries/${c.id}`}
      title={c.name}
      subtitle={fmtRange(c.arrive_date, c.depart_date)}
      coverUrl={c.cover_url}
      seed={c.code}
      countryCode={c.code}
      fallbackFlag={c.flag}
      status={<GeoStatusChip status={c.display} onPhoto className={extra?.statusClassName} />}
      footer={
        s && extra ? (
          <div className="flex flex-col gap-2 text-muted">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="flex items-center gap-1.5">
                <Building2 className="size-3.5" /> {tr("units.cities", { count: s.cities })}
              </span>
              <span className="flex items-center gap-1.5">
                <CalendarDays className="size-3.5" /> {tr("units.days", { count: s.days })}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {tr("units.places", { count: s.places })}
              </span>
              {tripLabel && <span className={cn("ms-auto truncate text-xs", trips > 1 && "rounded-full bg-ink/5 px-2 py-0.5 font-medium text-ink dark:bg-white/10")}>{tripLabel}</span>}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Wallet className="size-3.5 shrink-0" />
              {s.cap != null ? (
                <>
                  <span className="num shrink-0">
                    {formatMoney(s.estimated, extra.currency, { decimals: 0 })} / {formatMoney(s.cap, extra.currency, { decimals: 0 })}
                  </span>
                  <Progress className="h-1.5 flex-1" value={(s.estimated / s.cap) * 100} color={s.estimated > s.cap ? "var(--danger)" : "var(--visited)"} />
                </>
              ) : s.estimated > 0 ? (
                <span className="num">{t("cards.estimatedAmount", { amount: formatMoney(s.estimated, extra.currency, { decimals: 0 }) })}</span>
              ) : (
                <span>{t("countries.card.noEstimates")}</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="flex min-w-0 shrink-0 flex-col">
                <span className={cn("font-medium", s.entry.tone === "good" ? "text-visited" : s.entry.tone === "bad" ? "text-danger" : "text-muted")}>{s.entry.label}</span>
                {s.reverify && <span className="font-medium text-[#b57a14] dark:text-planned">{t("countries.detail.reverify")}</span>}
              </span>
              <span className="flex min-w-0 flex-1 items-center justify-end gap-2" title={s.prep.open.length ? t("countries.card.stillToDo", { steps: s.prep.open.map((o) => (o.detail ? `${o.label} (${o.detail})` : o.label)).join(", ") }) : t("trips.prep.allDone")}>
                <span className="num shrink-0">{t("trips.prep.percent", { percent: s.prep.percent })}</span>
                <Progress className="h-1.5 max-w-20" value={s.prep.percent} />
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
            <span className="flex items-center gap-1.5">
              <Building2 className="size-3.5" /> {tr("units.cities", { count: cityCount })}
            </span>
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5" /> {durationLabel(c.arrive_date, c.depart_date, dayCount)}
            </span>
            {showTrip && <span className="ms-auto truncate text-xs">{c.trip_title}</span>}
          </div>
        )
      }
    />
  );
}

/** `order` is the city's place in a sortable list: it shows beside the flag, and the status moves left to clear the drag handle the list lays over the card. */
export function CityCard({ c, placeCount, dayCount, order, info, currency }: { c: CityVM; placeCount: number; dayCount: number; order?: number; info?: CityCardInfo; currency?: string }) {
  const t = useTranslations();
  const stay = daysNightsText(c.arrive_date, c.depart_date);
  const NextIcon = info?.next?.mode ? (ITEM_KIND_META[info.next.mode as ItemKind]?.icon ?? ArrowRight) : ArrowRight;
  return (
    <PhotoCard
      href={`/cities/${c.id}`}
      title={c.name}
      subtitle={
        <span>
          {c.country_name}
          {c.arrive_date ? ` · ${fmtRange(c.arrive_date, c.depart_date)}` : ""}
        </span>
      }
      coverUrl={c.cover_url}
      seed={c.id}
      countryCode={c.country_code}
      fallbackIcon={Building2}
      topLeft={
        order != null ? (
          <span className="flex items-center gap-1.5">
            <span className="num grid size-6 place-items-center rounded-full bg-ink text-[11px] font-semibold text-bg">{order}</span>
            <FlagChip code={c.country_code} onPhoto />
          </span>
        ) : undefined
      }
      status={<GeoStatusChip status={c.display} onPhoto className={order != null ? "me-10" : undefined} />}
      footer={
        <div className="flex flex-col gap-1.5 text-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5">
              <MapPin className="size-3.5" /> {tr("units.places", { count: placeCount })}
            </span>
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5" /> {stay || tr("units.itineraryDays", { count: dayCount })}
            </span>
          </div>
          {info && (
            <>
              <span className={cn("flex min-w-0 items-center gap-1.5", !info.hotel && "text-muted/80")} data-testid="card-stay">
                <BedDouble className="size-3.5 shrink-0" /> <span className="truncate">{info.hotel ?? t("cities.list.noStay")}</span>
              </span>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                {info.budget ? (
                  <span className="num flex items-center gap-1.5" title={info.budget.spent ? t("cities.list.spentSoFar") : t("cities.list.estimated")}>
                    <Wallet className="size-3.5" /> {formatMoney(info.budget.amount, currency ?? "USD")}
                    <span className="text-[11px]">{info.budget.spent ? "spent" : t("cities.list.estimatedShort")}</span>
                  </span>
                ) : (
                  <span />
                )}
                {info.next && (
                  <span className={cn("flex min-w-0 items-center gap-1.5", !info.next.booked && "opacity-60")} title={info.next.booked ? t("enums.bookingStatus.booked") : t("cities.list.nextNotBooked")} data-testid="card-next">
                    <NextIcon className="size-3.5 shrink-0" /> <span className="truncate">→ {info.next.to}</span>
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      }
    />
  );
}
