import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { Cover } from "@/components/common/cover";
import { FlagChip } from "@/components/common/flag";
import { GeoStatusChip } from "@/components/common/status-chip";
import { durationLabel, fmtRange, fmtRangeCompact } from "@/lib/dates";
import type { CountryStop } from "@/lib/route-view";

const CITIES_SHOWN = 5;

/** One country across the whole column, for a trip with only one or two: the photo, then its cities. */
export function WideCountryCard({ s }: { s: CountryStop }) {
  const t = useTranslations();
  const href = `/countries/${s.id}`;
  const more = s.cities.length - CITIES_SHOWN;
  return (
    <article className="card grid overflow-hidden sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Link href={href} className="group relative block min-h-52 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <Cover src={s.coverUrl} alt={s.name} seed={s.code} flag={s.flag} className="absolute inset-0">
          <div className="photo-gradient absolute inset-0" />
          <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <FlagChip code={s.code} onPhoto />
            <GeoStatusChip status={s.display} onPhoto />
          </div>
          <div className="absolute inset-x-4 bottom-3.5 text-white">
            <h3 className="line-clamp-2 text-[22px] font-semibold leading-tight drop-shadow-sm">{s.name}</h3>
            <div className="mt-1 text-[13px] text-white/85">{fmtRange(s.arrive, s.depart)}</div>
          </div>
        </Cover>
      </Link>
      <div className="flex min-w-0 flex-col gap-3 p-4">
        {s.cities.length ? (
          <ul className="flex flex-col">
            {s.cities.slice(0, CITIES_SHOWN).map((c) => (
              <li key={c.id}>
                <Link href={`/cities/${c.id}`} className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-ink/[0.04]">
                  <span className="truncate text-sm font-medium">{c.name}</span>
                  <span className="num shrink-0 text-xs text-muted">
                    {[fmtRangeCompact(c.arrive, c.depart), c.nights ? tr("units.nights", { count: c.nights }) : null].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("trips.countriesSection.noCities")}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-sm text-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> {durationLabel(s.arrive, s.depart, s.itineraryDays)}
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5" /> {tr("units.places", { count: s.places })}
          </span>
          <Link href={href} className="ml-auto flex items-center gap-1 font-medium text-accent">
            {more > 0 ? `${more} more ${tr("units.citiesWord", { count: more })}` : t("trips.toast.open")} <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </article>
  );
}
