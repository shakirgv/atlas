import { tr } from "@/lib/i18n";
/** How long a visit takes, and the places close enough to walk to. Pure, so the defaults and the maths are tested. */
import { haversineKm } from "@/lib/utils";
import type { PlaceCategory } from "@/lib/types";
import { planningPrefs } from "@/lib/format";

/** Presets in minutes: 30m, 1h, 2h, 3h, half a day. */
export const DURATION_PRESETS = [30, 60, 120, 180, 240] as const;

import { DEFAULT_VISIT_MINUTES } from "@/lib/visit-defaults";
export { DEFAULT_VISIT_MINUTES };

/** Settings → Planning defaults first, then the built-in default for the category. */
export const defaultVisitMinutes = (category: string): number | null => planningPrefs().visitMinutes[category] ?? DEFAULT_VISIT_MINUTES[category as PlaceCategory] ?? null;

/** "30 min", "1 h", "1 h 30 min", "Half day". */
export function formatDuration(minutes: number): string {
  if (minutes === 240) return tr("places.duration.halfDay");
  if (minutes < 60) return tr("units.durationMinutes", { minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? tr("units.durationHoursMinutes", { hours: h, minutes: m }) : `${h} h`;
}

/** Hours with one decimal at most: 7.5 → "7.5 h", 8 → "8 h". */
export function formatHours(minutes: number): string {
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${h} h`;
}

/** Walking speed for the "≈ N min walk" estimate, in km/h. A straight line, so it is only an estimate. */
export const WALK_KMH = 5;
export const NEARBY_KM = 1.5;

export const walkMinutes = (km: number) => Math.max(1, Math.round((km / WALK_KMH) * 60));

type Pin = { id: string; city_id: string; lat: number | null; lng: number | null };

/** Up to `limit` other places in the same city within `maxKm`, nearest first, with a walking estimate. */
export function nearbyPlaces<T extends Pin>(place: Pin, others: T[], { maxKm = NEARBY_KM, limit = 3 } = {}): { place: T; km: number; minutes: number }[] {
  if (place.lat == null || place.lng == null) return [];
  const from = { lat: place.lat, lng: place.lng };
  return others
    .filter((o) => o.id !== place.id && o.city_id === place.city_id && o.lat != null && o.lng != null)
    .map((o) => ({ place: o, km: haversineKm(from, { lat: o.lat!, lng: o.lng! }) }))
    .filter((x) => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((x) => ({ ...x, minutes: walkMinutes(x.km) }));
}

/** The stops' planned hours for one day. Stops without a length count for nothing. */
export function plannedMinutes(stops: { duration_minutes?: number | null; start_time?: string | null; end_time?: string | null }[]): number {
  return stops.reduce((sum, s) => {
    if (s.duration_minutes) return sum + s.duration_minutes;
    if (s.start_time && s.end_time) {
      const [sh, sm] = s.start_time.split(":").map(Number);
      const [eh, em] = s.end_time.split(":").map(Number);
      const d = (eh! * 60 + em!) - (sh! * 60 + sm!);
      return d > 0 ? sum + d : sum;
    }
    return sum;
  }, 0);
}

/** A day longer than this many hours of planned stops gets a warning. */
export const LONG_DAY_HOURS = 10;
