"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BedDouble, Camera, MapPin, Plane } from "lucide-react";
import type { PlaceVM } from "@/lib/data";
import { dayColor, UNSCHEDULED_COLOR, type DayOption } from "@/lib/city-page";
import { distanceKm } from "@/lib/geo";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { normalizeName } from "@/lib/normalize-name";
import type { PhotoPin } from "@/lib/photo-pins";
import { transportMeta } from "@/lib/transport";
import type { PlaceCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGeocode } from "@/hooks/use-geocode";
import { MapView, type MapMarker } from "@/components/map/map";
import { PhotoLightbox } from "@/components/photos/photo-grid";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/misc";
import { NativeSelect } from "@/components/ui/input";

/** A place the map should find by name: the hotel's address, or where the way in arrives. */
export type MapAnchor = { label: string; query: string; mode?: string | null };

type Props = {
  city: { name: string; lat: number | null; lng: number | null; country_code: string };
  places: PlaceVM[];
  pins: PhotoPin[];
  /** Day numbers each place is planned on. */
  dayOf: Record<string, number[]>;
  days: DayOption[];
  hotel: MapAnchor | null;
  arrival: MapAnchor | null;
  departure: MapAnchor | null;
  onSchedule: (place: PlaceVM, dayId: string) => void;
  className?: string;
};

/** The first result for a text, when it lies near the city: a wrong match on another continent is no use. */
function useAnchor(anchor: MapAnchor | null, city: Props["city"]) {
  const near = city.lat != null && city.lng != null ? { lat: city.lat, lng: city.lng } : null;
  const { results } = useGeocode(anchor?.query ?? "", { layer: "any", country: city.country_code || null, near, enabled: Boolean(anchor && near) });
  const hit = results.find((r) => !near || distanceKm(near, { lat: r.lat, lng: r.lng }) < 150);
  return hit && anchor ? { lat: hit.lat, lng: hit.lng, label: anchor.label, mode: anchor.mode ?? null } : null;
}

/**
 * One map for a city: its places (a category icon, coloured by the itinerary day they are on, grey when
 * unscheduled), the hotel, the arrival and departure points, and its photos as a layer. Filter by day.
 */
export function CityMap({ city, places, pins, dayOf, days, hotel, arrival, departure, onSchedule, className }: Props) {
  const t = useTranslations();
  const [showPlaces, setShowPlaces] = useState(true);
  const [showPhotos, setShowPhotos] = useState(true);
  const [dayFilter, setDayFilter] = useState<"all" | number>("all");
  const [photoIndex, setPhotoIndex] = useState(-1);
  const pinPhotos = useMemo(() => pins.map((p) => p.photo), [pins]);

  // A hotel that is also saved as a place already has its coordinates.
  const hotelPlace = useMemo(() => {
    if (!hotel) return null;
    const want = normalizeName(hotel.label);
    return places.find((p) => p.category === "stay" && p.lat != null && p.lng != null && want && (normalizeName(p.name).includes(want) || want.includes(normalizeName(p.name)))) ?? null;
  }, [hotel, places]);
  const hotelFound = useAnchor(hotelPlace ? null : hotel, city);
  const arrivalFound = useAnchor(arrival, city);
  const departureFound = useAnchor(departure, city);
  const hotelAt = useMemo(() => (hotelPlace ? { lat: hotelPlace.lat!, lng: hotelPlace.lng!, label: hotel!.label } : hotelFound), [hotelPlace, hotel, hotelFound]);

  const placeMarkers = useMemo<MapMarker[]>(
    () =>
      places.flatMap((p) => {
        if (p.lat == null || p.lng == null) return [];
        const on = dayOf[p.id] ?? [];
        if (dayFilter !== "all" && !on.includes(dayFilter)) return [];
        const meta = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
        return [
          {
            id: p.id,
            lat: p.lat,
            lng: p.lng,
            label: on.length ? `${p.name} · Day ${on.join(", ")}` : t("cities.cityMap.notScheduled", { name: p.name }),
            color: on.length ? dayColor(on[0]!) : UNSCHEDULED_COLOR,
            badge: <meta.icon />,
            popup: (
              <div className="flex min-w-44 flex-col gap-2.5">
                <span className="flex flex-col">
                  <span className="break-words text-sm font-semibold">{p.name}</span>
                  <span className="text-xs opacity-70">
                    {meta.label} · {on.length ? t("cities.places.dayBadge", { days: on.join(", ") }) : t("cities.map.notScheduled")}
                  </span>
                </span>
                {/* The map's popup styles colour links, so the button's text colour has to insist. */}
                <Button asChild size="sm" className="!text-primary-fg">
                  <Link href={`/places?open=${p.id}`}>
                    {t("common.open")} <ArrowRight />
                  </Link>
                </Button>
                {days.length > 0 && (
                  <NativeSelect aria-label={t("cities.places.addToDay")} value="" onChange={(e) => e.target.value && onSchedule(p, e.target.value)} className="h-9 text-sm">
                    <option value="">{t("cities.map.addToDayMenu")}</option>
                    {days.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </div>
            ),
          },
        ];
      }),
    [places, dayOf, dayFilter, days, onSchedule],
  );
  const anchorMarkers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = [];
    if (hotelAt) out.push({ id: "anchor:hotel", lat: hotelAt.lat, lng: hotelAt.lng, label: t("cities.map.hotel", { name: hotelAt.label }), color: "#5A6B8C", badge: <BedDouble /> });
    for (const [id, a] of [["anchor:in", arrivalFound], ["anchor:out", departureFound]] as const) {
      if (!a) continue;
      const Icon = transportMeta(a.mode).icon;
      out.push({ id, lat: a.lat, lng: a.lng, label: tr(id === "anchor:in" ? "cities.map.arrival" : "cities.map.departure", { name: a.label }), color: "#4B7BA8", badge: <Icon /> });
    }
    return out;
  }, [hotelAt, arrivalFound, departureFound]);
  const photoMarkers = useMemo<MapMarker[]>(() => pins.map((p) => ({ id: p.photo.id, lat: p.lat, lng: p.lng, label: p.label, image: p.photo.thumb_url })), [pins]);
  const markers = useMemo(() => [...(showPhotos ? photoMarkers : []), ...(showPlaces ? placeMarkers : []), ...anchorMarkers], [showPhotos, photoMarkers, showPlaces, placeMarkers, anchorMarkers]);
  // Everything that could be shown, so switching a layer or a day doesn't throw away where the map has been moved to.
  const fitKey = [...photoMarkers, ...places.filter((p) => p.lat != null).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng })), ...anchorMarkers].map((m) => `${m.id}:${m.lat},${m.lng}`).join("|");
  const total = placeMarkers.length + photoMarkers.length + anchorMarkers.length;
  const mappable = places.filter((p) => p.lat != null && p.lng != null).length;
  const unmapped = places.length - mappable;

  return (
    <div className={cn("card overflow-hidden", className)} data-testid="city-map">
      <div role="group" aria-label={t("cities.map.layers")} className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">
        <FilterChip active={showPlaces && mappable > 0} disabled={!mappable} onClick={() => setShowPlaces((v) => !v)} className="disabled:opacity-50">
          <MapPin /> {t("cities.detail.places")} <span className="num text-xs opacity-60">{mappable}</span>
        </FilterChip>
        <FilterChip active={showPhotos && photoMarkers.length > 0} disabled={!photoMarkers.length} onClick={() => setShowPhotos((v) => !v)} className="disabled:opacity-50">
          <Camera /> {t("cities.map.photos")} <span className="num text-xs opacity-60">{photoMarkers.length}</span>
        </FilterChip>
        {unmapped > 0 && <span className="px-1 text-xs text-muted">{tr("cities.map.placesNoCoordinates", { count: unmapped })}</span>}
      </div>
      {days.length > 0 && (
        <div role="group" aria-label={t("cities.map.filterByDay")} className="scrollbar-none flex gap-2 overflow-x-auto border-b border-border p-2.5">
          <FilterChip active={dayFilter === "all"} onClick={() => setDayFilter("all")}>
            {t("cities.list.all")}
          </FilterChip>
          {days.map((d) => (
            <FilterChip key={d.id} active={dayFilter === d.dayNumber} onClick={() => setDayFilter(d.dayNumber)} className="shrink-0">
              <span className="size-2 rounded-full" style={{ background: dayColor(d.dayNumber) }} />
              {d.label}
            </FilterChip>
          ))}
        </div>
      )}
      <MapView
        className="h-[360px] lg:h-[clamp(20rem,52vh,32rem)]"
        markers={markers}
        allowEmpty={total > 0 || Boolean(city.lat != null)}
        center={city.lat != null && city.lng != null ? [city.lat, city.lng] : undefined}
        fitKey={fitKey}
        onMarkerClick={(id) => {
          const i = pinPhotos.findIndex((p) => p.id === id);
          if (i >= 0) setPhotoIndex(i);
        }}
        emptyLabel={t("cities.map.nothingHere")}
      />
      <ul aria-label={t("cities.map.legend")} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-3 py-2.5 text-xs text-muted">
        {days.slice(0, 8).map((d) => (
          <li key={d.id} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: dayColor(d.dayNumber) }} /> {d.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: UNSCHEDULED_COLOR }} /> {t("cities.map.notScheduled")}
        </li>
        <li className="flex items-center gap-1.5">
          <BedDouble className="size-3.5" /> {t("enums.bookingType.hotel")}
        </li>
        <li className="flex items-center gap-1.5">
          <Plane className="size-3.5" /> {t("cities.cityMap.arrivalDeparture")}
        </li>
      </ul>
      {pinPhotos.length > 0 && <PhotoLightbox photos={pinPhotos} index={photoIndex} onClose={() => setPhotoIndex(-1)} />}
    </div>
  );
}
