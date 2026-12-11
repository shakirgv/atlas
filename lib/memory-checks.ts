import { tr } from "@/lib/i18n";
import { distanceKm } from "@/lib/geo";
import { fmtDate } from "@/lib/dates";

/**
 * Pure checks for memories: does the date, itinerary day, city and place agree; which type is the
 * memory (before / during / after the trip); and what the photos' EXIF suggests. Nothing here
 * changes data: the UI offers each fix and saves it only when I click.
 */

export const MEMORY_TYPES = ["before", "during", "after"] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];
export const MEMORY_TYPE_LABEL: Record<MemoryType, string> = { get before() { return tr("memories.types.before"); }, get during() { return tr("memories.types.during"); }, get after() { return tr("memories.types.after"); } };
export const MEMORY_TYPE_HINT: Record<MemoryType, string> = { get before() { return tr("memories.types.beforeHint"); }, get during() { return tr("memories.types.duringHint"); }, get after() { return tr("memories.types.afterHint"); } };

/** Before the first day, during it, or after the last. Without trip dates a memory counts as "during". */
export function autoMemoryType(date: string, start: string | null | undefined, end: string | null | undefined): MemoryType {
  if (start && date < start.slice(0, 10)) return "before";
  if (end && date > end.slice(0, 10)) return "after";
  return "during";
}

/** The stored type when I chose one, else the one the dates give. */
export function memoryTypeOf(m: { date: string; memory_type?: string | null }, start: string | null | undefined, end: string | null | undefined): MemoryType {
  return (MEMORY_TYPES as readonly string[]).includes(m.memory_type ?? "") ? (m.memory_type as MemoryType) : autoMemoryType(m.date, start, end);
}

// ---------------------------------------------------------------------------
// Moods: the stored value stays the emoji; each one gets a name.
// ---------------------------------------------------------------------------
export const MOODS = [
  { emoji: "😊", get label() { return tr("memories.moods.happy"); } },
  { emoji: "🤩", get label() { return tr("memories.moods.amazed"); } },
  { emoji: "😌", get label() { return tr("memories.moods.calm"); } },
  { emoji: "😋", get label() { return tr("memories.moods.delicious"); } },
  { emoji: "🥹", get label() { return tr("memories.moods.moved"); } },
  { emoji: "😴", get label() { return tr("memories.moods.tired"); } },
  { emoji: "🌅", get label() { return tr("memories.moods.scenic"); } },
  { emoji: "✨", get label() { return tr("memories.moods.magical"); } },
  { emoji: "🥾", get label() { return tr("memories.moods.adventurous"); } },
  { emoji: "😅", get label() { return tr("memories.moods.grateful"); } },
] as const;
export const moodLabel = (emoji: string | null | undefined) => MOODS.find((m) => m.emoji === emoji)?.label ?? null;

// ---------------------------------------------------------------------------
// Conflicts between date, day, city and place
// ---------------------------------------------------------------------------
type CheckMemory = { id: string; date: string; trip_country_id: string | null; city_id: string | null; place_id: string | null; itinerary_day_id: string | null };
type CheckDay = { id: string; trip_country_id: string; day_number: number; date: string | null; city_id: string | null };
type CheckCity = { id: string; name: string; trip_country_id: string; arrive_date?: string | null; depart_date?: string | null };
type CheckPlace = { id: string; name: string; city_id: string };
export type CheckContext = { days: CheckDay[]; cities: CheckCity[]; places: CheckPlace[] };

/** What a one-click fix writes. Only the fields named change. */
export type MemoryPatch = { city_id?: string | null; trip_country_id?: string | null; place_id?: string | null; itinerary_day_id?: string | null; date?: string };
export type ConflictFix = { label: string; patch: MemoryPatch } | { label: string; edit: true };
export type MemoryConflict = { kind: "day-city" | "place-city" | "day-date"; message: string; fixes: ConflictFix[] };

const onDate = (c: CheckCity | undefined, date: string | null) => Boolean(c && date && c.arrive_date && c.depart_date && date >= c.arrive_date.slice(0, 10) && date <= c.depart_date.slice(0, 10));

/** The memory's day on this date in this city, if the itinerary has one. */
function dayFor(ctx: CheckContext, cityId: string | null, date: string): CheckDay | undefined {
  const sameDate = ctx.days.filter((d) => d.date === date);
  return sameDate.find((d) => d.city_id === cityId) ?? (cityId ? undefined : sameDate[0]);
}

export function memoryConflicts(m: CheckMemory, ctx: CheckContext): MemoryConflict[] {
  const out: MemoryConflict[] = [];
  const city = ctx.cities.find((c) => c.id === m.city_id);
  const day = m.itinerary_day_id ? ctx.days.find((d) => d.id === m.itinerary_day_id) : undefined;
  const place = m.place_id ? ctx.places.find((p) => p.id === m.place_id) : undefined;
  const cityPatch = (c: CheckCity): MemoryPatch => ({ city_id: c.id, trip_country_id: c.trip_country_id });

  if (day && day.city_id && city && day.city_id !== city.id) {
    const dayCity = ctx.cities.find((c) => c.id === day.city_id);
    // A travel day belongs to both cities: leaving one and arriving in the other is not a conflict.
    const travelDay = onDate(city, day.date) && onDate(dayCity, day.date);
    if (dayCity && !travelDay) {
      const better = dayFor(ctx, city.id, m.date);
      out.push({
        kind: "day-city",
        message: tr("memories.checks.dayCity", { day: day.day_number, dayCity: dayCity.name, city: city.name }),
        fixes: [{ label: tr("entry.useDate", { date: dayCity.name }), patch: cityPatch(dayCity) }, better ? { label: tr("memories.checks.changeToDay", { day: better.day_number }), patch: { itinerary_day_id: better.id } } : { label: tr("memories.checks.changeDay"), edit: true }],
      });
    }
  }
  if (place && city && place.city_id !== city.id) {
    const placeCity = ctx.cities.find((c) => c.id === place.city_id);
    if (placeCity) {
      out.push({
        kind: "place-city",
        message: tr("memories.checks.placeCity", { place: place.name, placeCity: placeCity.name, city: city.name }),
        fixes: [
          { label: tr("entry.useDate", { date: placeCity.name }), patch: cityPatch(placeCity) },
          { label: tr("memories.checks.removePlace"), patch: { place_id: null } },
        ],
      });
    }
  }
  if (day?.date && day.date !== m.date) {
    const better = dayFor(ctx, m.city_id ?? day.city_id, m.date);
    out.push({
      kind: "day-date",
      message: tr("memories.checks.dayDate", { day: day.day_number, dayDate: fmtDate(day.date, "d MMM"), date: fmtDate(m.date, "d MMM") }),
      fixes: [{ label: tr("entry.useDate", { date: fmtDate(day.date, "d MMM") }), patch: { date: day.date } }, better ? { label: tr("memories.checks.changeToDay", { day: better.day_number }), patch: { itinerary_day_id: better.id } } : { label: tr("memories.checks.changeDay"), edit: true }],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// EXIF suggestions (never blocking)
// ---------------------------------------------------------------------------
export const EXIF_DATE_DAYS = 1;
export const EXIF_PLACE_KM = 50;
export const PLACE_MATCH_KM = 0.3;

type Point = { lat: number; lng: number };
const DAY_MS = 86_400_000;

/** The calendar date a photo was taken on, as the camera wrote it (EXIF has no time zone). */
export const exifDate = (takenAt: string | null | undefined) => (takenAt && /^\d{4}-\d{2}-\d{2}/.test(takenAt) ? takenAt.slice(0, 10) : null);

export function daysApart(a: string, b: string) {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;
}

export type PhotoSuggestion = { date: string | null; point: Point | null; km: number | null };

/**
 * What a photo's EXIF says that the memory doesn't: a date more than a day apart, a place more than
 * 50 km from the memory's city. Null when they agree or the photo has no EXIF.
 */
export function photoSuggestion(photo: { taken_at: string | null; lat: number | null; lng: number | null }, memory: { date: string }, city: { lat: number | null; lng: number | null } | null | undefined): PhotoSuggestion | null {
  const d = exifDate(photo.taken_at);
  const date = d && daysApart(d, memory.date) > EXIF_DATE_DAYS ? d : null;
  let point: Point | null = null;
  let km: number | null = null;
  if (photo.lat != null && photo.lng != null && city?.lat != null && city.lng != null) {
    km = distanceKm({ lat: photo.lat, lng: photo.lng }, { lat: city.lat, lng: city.lng });
    if (km > EXIF_PLACE_KM) point = { lat: photo.lat, lng: photo.lng };
  }
  return date || point ? { date, point, km } : null;
}

/** The date and place a gallery shows for a photo: the memory's, unless I chose the photo's own. */
export function photoLabelValues(
  photo: { taken_at: string | null; use_own_date?: boolean | null; use_own_place?: boolean | null; lat: number | null; lng: number | null },
  memory: { date: string },
  cityName: string | null,
  nearName?: string | null,
) {
  const own = exifDate(photo.taken_at);
  const date = photo.use_own_date && own ? own : memory.date;
  const place = photo.use_own_place && nearName ? nearName : cityName;
  const differs = Boolean(own && daysApart(own, memory.date) > EXIF_DATE_DAYS);
  return { date, place, exifDate: own, exifDiffers: differs && !photo.use_own_date };
}

// ---------------------------------------------------------------------------
// Autofill a new memory from its photos
// ---------------------------------------------------------------------------
type GeoCity = { id: string; name: string; trip_country_id: string; lat: number | null; lng: number | null };
type GeoPlace = { id: string; name: string; city_id: string; lat: number | null; lng: number | null };

export type Autofill = { date: string | null; city: GeoCity | null; place: GeoPlace | null };

/** The most common EXIF date (ties: the earliest), the nearest trip city within 50 km and the nearest planned place within 300 m. */
export function autofillFromPhotos(photos: { taken_at: string | null; lat: number | null; lng: number | null }[], cities: GeoCity[], places: GeoPlace[]): Autofill {
  const counts = new Map<string, number>();
  for (const p of photos) {
    const d = exifDate(p.taken_at);
    if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const date = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  const gps = photos.filter((p) => p.lat != null && p.lng != null).map((p) => ({ lat: p.lat!, lng: p.lng! }));
  const nearest = <T extends { lat: number | null; lng: number | null }>(list: T[], max: number) => {
    let best: { item: T; km: number } | null = null;
    for (const item of list) {
      if (item.lat == null || item.lng == null) continue;
      for (const g of gps) {
        const km = distanceKm(g, { lat: item.lat, lng: item.lng });
        if (km <= max && (!best || km < best.km)) best = { item, km };
      }
    }
    return best?.item ?? null;
  };
  const place = nearest(places, PLACE_MATCH_KM);
  const city = place ? (cities.find((c) => c.id === place.city_id) ?? nearest(cities, EXIF_PLACE_KM)) : nearest(cities, EXIF_PLACE_KM);
  return { date, city, place };
}

/** Cover first, then the rest in their order. Without a chosen cover the first photo is the cover. */
export function coverFirst<T extends { id: string }>(photos: T[], coverId: string | null | undefined): T[] {
  const i = coverId ? photos.findIndex((p) => p.id === coverId) : -1;
  return i <= 0 ? photos : [photos[i]!, ...photos.slice(0, i), ...photos.slice(i + 1)];
}

/** A draft stays under Drafts on the Memories page: it isn't in the timeline, stats, Dashboard, journal or shares. */
export const isDraft = (m: { is_draft?: boolean | null }) => m.is_draft === true;
