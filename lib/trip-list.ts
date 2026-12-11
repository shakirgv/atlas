import { tr } from "@/lib/i18n";
/** The Trips page: what a card holds, and how cards are searched, sorted and grouped. Pure. */
import { daysBetween } from "@/lib/dates";
import { tripCountdown } from "@/lib/trip-status";
import { prepSummary, progressFor, routeOrder, rowsByTrip, tripBudget, tripCoverPath, type PrepSummary, type TripRows } from "@/lib/trip-view";
import type { ProgressInput } from "@/lib/trip-progress";
import type { LegHome } from "@/lib/trip-legs";
import type { TripStatus } from "@/lib/types";
import { compareText } from "@/lib/format";

export type TripListItem = {
  id: string;
  title: string;
  status: TripStatus;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  archived: boolean;
  /** Loaded from Settings → Data → Sample data. */
  sample?: boolean;
  coverUrl: string | null;
  countries: { name: string; flag: string }[];
  cityCount: number;
  dayCount: number;
  countdown: string | null;
  budget: number | null;
  /** Null once the trip is over: there is nothing left to prepare. */
  prep: PrepSummary | null;
};

type Graph = Parameters<typeof rowsByTrip<
  TripRows["countries"][number] & { trip_id: string; name: string; flag: string },
  TripRows["cities"][number],
  TripRows["days"][number],
  TripRows["items"][number],
  TripRows["expenses"][number] & { trip_id: string },
  TripRows["bookings"][number] & { trip_id: string },
  TripRows["packing"][number] & { trip_id: string }
>>[0] & {
  trips: (ProgressInput["trip"] & { title: string; created_at: string; archived_at?: string | null; cover_path: string | null })[];
  documents: ProgressInput["documents"];
  /** Present when the caller loaded what the "Required for this trip" slots need. */
  slotData?: NonNullable<ProgressInput["slotData"]>;
};

/** One card per trip, and the storage path of the picture each one shows. */
export function listItems(graph: Graph, today: string, home: LegHome) {
  const of = rowsByTrip(graph);
  const coverPaths = new Map<string, string>();
  const items: TripListItem[] = graph.trips.map((trip) => {
    const rows = of(trip.id);
    const route = routeOrder(rows.countries, rows.cities);
    const cover = tripCoverPath(trip, rows.countries, rows.cities);
    if (cover) coverPaths.set(trip.id, cover);
    const status = trip.status as TripStatus;
    return {
      id: trip.id,
      title: trip.title,
      status,
      start_date: trip.start_date,
      end_date: trip.end_date,
      created_at: trip.created_at,
      archived: Boolean(trip.archived_at),
      sample: Boolean((trip as { is_sample?: boolean }).is_sample),
      coverUrl: null,
      countries: route.countries.map((c) => ({ name: c.name, flag: c.flag })),
      cityCount: rows.cities.length,
      dayCount: daysBetween(trip.start_date, trip.end_date),
      // A dream has no date to count down to.
      countdown: status === "dreaming" ? null : tripCountdown(trip, today),
      budget: tripBudget(trip, rows.countries) || null,
      prep: status === "completed" ? null : prepSummary(progressFor(trip, rows, graph.documents, today, home, graph.slotData)),
    };
  });
  return { items, coverPaths };
}

export const TRIP_SORTS = ["start", "name", "created"] as const;
export type TripSort = (typeof TRIP_SORTS)[number];

export const TRIP_VIEWS = ["grid", "list"] as const;
export type TripView = (typeof TRIP_VIEWS)[number];

export type TripSectionKey = "ongoing" | "upcoming" | "dreaming" | "completed" | "archived";
export type TripSection = { key: TripSectionKey; title: string; trips: TripListItem[] };

const TITLES: Record<TripSectionKey, string> = { get ongoing() { return tr("trips.sections.ongoing"); }, get upcoming() { return tr("trips.sections.upcoming"); }, get dreaming() { return tr("trips.sections.dreaming"); }, get completed() { return tr("trips.sections.completed"); }, get archived() { return tr("trips.sections.archived"); } };

const sectionOf = (t: TripListItem): TripSectionKey => (t.archived ? "archived" : t.status === "planning" ? "upcoming" : t.status);

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Matches the trip's name or any of its countries. */
export function searchTrips(trips: TripListItem[], query: string) {
  const q = fold(query.trim());
  if (!q) return trips;
  return trips.filter((t) => fold(t.title).includes(q) || t.countries.some((c) => fold(c.name).includes(q)));
}

function compare(sort: TripSort, section: TripSectionKey) {
  return (a: TripListItem, b: TripListItem) => {
    if (sort === "name") return compareText(a.title, b.title);
    if (sort === "created") return b.created_at.localeCompare(a.created_at);
    // By date: the next one first, but finished trips newest first. Trips without dates go last either way.
    const newest = section === "completed" || section === "archived";
    const x = (newest ? (a.end_date ?? a.start_date) : (a.start_date ?? a.end_date)) ?? null;
    const y = (newest ? (b.end_date ?? b.start_date) : (b.start_date ?? b.end_date)) ?? null;
    if (x === y) return compareText(a.title, b.title);
    if (!x) return 1;
    if (!y) return -1;
    return newest ? y.localeCompare(x) : x.localeCompare(y);
  };
}

/** Sections in the order shown. Empty ones are left out. */
export function groupTrips(trips: TripListItem[], sort: TripSort): TripSection[] {
  return (Object.keys(TITLES) as TripSectionKey[]).flatMap((key) => {
    const list = trips.filter((t) => sectionOf(t) === key).sort(compare(sort, key));
    return list.length ? [{ key, title: TITLES[key], trips: list }] : [];
  });
}
