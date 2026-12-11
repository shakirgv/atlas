import { tr } from "@/lib/i18n";
import type { DisplayStatus, GeoStatus, PlaceStatus, TripStatus } from "@/lib/types";
import { isOngoing, todayIso } from "@/lib/dates";

/** Country statuses, plus the map-only Dream (a country in a dream trip, see lib/map-status.ts). */
export const GEO_STATUS_META: Record<DisplayStatus | "dream", { label: string; color: string; soft: string }> = {
  visited: { get label() { return tr("enums.geoStatus.visited"); }, color: "var(--visited)", soft: "var(--visited-soft)" },
  planned: { get label() { return tr("enums.geoStatus.planned"); }, color: "var(--planned)", soft: "var(--planned-soft)" },
  wishlist: { get label() { return tr("enums.geoStatus.wishlist"); }, color: "var(--wishlist)", soft: "var(--wishlist-soft)" },
  ongoing: { get label() { return tr("enums.geoStatus.ongoing"); }, color: "var(--accent)", soft: "var(--accent-soft)" },
  dream: { get label() { return tr("enums.geoStatus.dream"); }, color: "var(--dream)", soft: "var(--dream-soft)" },
};

export const TRIP_STATUS_META: Record<TripStatus, { label: string; color: string; soft: string }> = {
  dreaming: { get label() { return tr("enums.geoStatus.dream"); }, color: "var(--dream)", soft: "var(--dream-soft)" },
  planning: { get label() { return tr("trips.status.planning"); }, color: "var(--planned)", soft: "var(--planned-soft)" },
  ongoing: { get label() { return tr("enums.geoStatus.ongoing"); }, color: "var(--accent)", soft: "var(--accent-soft)" },
  completed: { get label() { return tr("trips.sections.completed"); }, color: "var(--visited)", soft: "var(--visited-soft)" },
};

export const PLACE_STATUS_META: Record<PlaceStatus, { label: string; color: string; soft: string }> = {
  want: { get label() { return tr("enums.placeStatus.want"); }, color: "var(--wishlist)", soft: "var(--wishlist-soft)" },
  planned: { get label() { return tr("enums.geoStatus.planned"); }, color: "var(--planned)", soft: "var(--planned-soft)" },
  visited: { get label() { return tr("enums.geoStatus.visited"); }, color: "var(--visited)", soft: "var(--visited-soft)" },
};

/** Derive the display status: "ongoing" when today is within the dates (and not already visited). */
export function displayStatus(
  status: string,
  arrive: string | null | undefined,
  depart: string | null | undefined,
): DisplayStatus {
  const s = (status as GeoStatus) ?? "planned";
  if (s !== "visited" && isOngoing(arrive, depart)) return "ongoing";
  return s;
}

/**
 * A country stop's status follows its dates: past is Visited, today within the dates is Ongoing
 * (see displayStatus), future is Planned. Only a stop without full dates keeps what was chosen:
 * Wishlist, Planned, or Visited for an old trip whose dates were never recorded.
 */
export function autoGeoStatus(stored: string, arrive: string | null | undefined, depart: string | null | undefined, today = todayIso()): GeoStatus {
  if (arrive && depart) return depart < today ? "visited" : "planned";
  return (["wishlist", "planned", "visited"] as const).includes(stored as GeoStatus) ? (stored as GeoStatus) : "planned";
}

/** Map priority when a country appears in several trips: visited > planned > wishlist. */
export function strongerStatus(a: GeoStatus | undefined, b: GeoStatus): GeoStatus {
  const rank: Record<GeoStatus, number> = { wishlist: 1, planned: 2, visited: 3 };
  if (!a) return b;
  return rank[b] > rank[a] ? b : a;
}
