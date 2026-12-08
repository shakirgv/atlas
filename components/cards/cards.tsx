import { Building2, CalendarDays, MapPin } from "lucide-react";
import { FlagChip } from "@/components/common/flag";
import { PhotoCard } from "@/components/common/photo-card";
import { GeoStatusChip } from "@/components/common/status-chip";
import { durationLabel, fmtRange } from "@/lib/dates";
import type { CityVM, CountryVM } from "@/lib/data";
import { pluralize } from "@/lib/utils";

type CountryCardData = Pick<CountryVM, "id" | "name" | "code" | "flag" | "display" | "cover_url" | "arrive_date" | "depart_date" | "trip_title">;

export function CountryCard({ c, cityCount, dayCount, showTrip }: { c: CountryCardData; cityCount: number; dayCount: number; showTrip?: boolean }) {
  return (
    <PhotoCard
      href={`/countries/${c.id}`}
      title={c.name}
      subtitle={fmtRange(c.arrive_date, c.depart_date)}
      coverUrl={c.cover_url}
      seed={c.code}
      countryCode={c.code}
      fallbackFlag={c.flag}
      status={<GeoStatusChip status={c.display} onPhoto />}
      footer={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
          <span className="flex items-center gap-1.5">
            <Building2 className="size-3.5" /> {pluralize(cityCount, "city", "cities")}
          </span>
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> {durationLabel(c.arrive_date, c.depart_date, dayCount)}
          </span>
          {showTrip && <span className="ml-auto truncate text-xs">{c.trip_title}</span>}
        </div>
      }
    />
  );
}

/** `order` is the city's place in a sortable list: it shows beside the flag, and the status moves left to clear the drag handle the list lays over the card. */
export function CityCard({ c, placeCount, dayCount, order }: { c: CityVM; placeCount: number; dayCount: number; order?: number }) {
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
      status={<GeoStatusChip status={c.display} onPhoto className={order != null ? "mr-10" : undefined} />}
      footer={
        <div className="flex items-center gap-4 text-muted">
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5" /> {pluralize(placeCount, "place")}
          </span>
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> {pluralize(dayCount, "day")}
          </span>
        </div>
      }
    />
  );
}
