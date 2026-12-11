import { tr } from "@/lib/i18n";
/** Heads-up lines for Events and Inspiration. Pure, for tests. */
import type { Alert } from "@/lib/alerts";
import { countryName } from "@/lib/countries";
import { daysUntil, fmtDate, toDate } from "@/lib/dates";
import type { EventView } from "@/lib/events/model";

export const HOLIDAY_LEAD_DAYS = 7;
export const INSPIRATION_LEAD_DAYS = 30;

/**
 * "8 Mar is a public holiday in Russia: check opening hours for your plans that day", from 7 days before, and only
 * when that day has itinerary stops. `plannedDates` holds each trip's dates with stops ("tripId:YYYY-MM-DD").
 */
export function holidayAlerts(events: Pick<EventView, "id" | "category" | "status" | "startDate" | "countryCode" | "tripId" | "title">[], plannedDates: Set<string>, today: string): Alert[] {
  const now = toDate(today)!;
  return events.flatMap((e) => {
    if (e.category !== "holiday" || e.status === "dismissed" || !e.tripId) return [];
    const left = daysUntil(e.startDate, now);
    if (left === null || left < 0 || left > HOLIDAY_LEAD_DAYS || !plannedDates.has(`${e.tripId}:${e.startDate}`)) return [];
    return [
      {
        id: `holiday-${e.id}`,
        level: "info" as const,
        kind: "events" as const,
        title: tr("events.headsUpHoliday", { date: fmtDate(e.startDate, "d MMM"), country: countryName(e.countryCode) }),
        detail: e.title,
        href: `/trips/${e.tripId}?tab=events`,
      },
    ];
  });
}

/**
 * "5 inspiration items with places not reviewed for Russia Winter 2027", from 30 days before the trip until it
 * ends. `pendingByTrip` counts, per trip, the items (not archived) with suggestions still waiting.
 */
export function inspirationAlerts(pendingByTrip: Map<string, number>, trips: { id: string; title: string; start_date: string | null; end_date: string | null; status: string; is_sample?: boolean }[], today: string): Alert[] {
  const now = toDate(today)!;
  return trips.flatMap((t) => {
    const n = pendingByTrip.get(t.id) ?? 0;
    if (!n || t.status === "dreaming" || t.is_sample || !t.start_date) return [];
    const left = daysUntil(t.start_date, now);
    if (left === null || left > INSPIRATION_LEAD_DAYS || (t.end_date && t.end_date < today)) return [];
    return [
      {
        id: `inspiration-${t.id}`,
        level: "info" as const,
        kind: "places" as const,
        title: tr("lib.eventsHeadsUp.placesNotReviewed", { inspirationItems: tr("units.inspirationItems", { count: n }), title: t.title }),
        detail: tr("inspiration.headsUpDetail"),
        href: `/inspiration?trip=${t.id}`,
        action: tr("common.review"),
      },
    ];
  });
}
