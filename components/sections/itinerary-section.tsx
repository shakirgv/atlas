import { loadGraph } from "@/lib/data";
import { getRates } from "@/lib/fx";
import { JETLAG_STRONG_HOURS } from "@/lib/jetlag";
import { buildStops } from "@/lib/route";
import { travelDayLabel, travelDays } from "@/lib/stay";
import { tripRoute } from "@/lib/server/route-data";
import { ItineraryPlanner } from "@/components/itinerary/planner";
import type { SectionContext } from "./bookings-section";
import type { DayEvents } from "@/components/events/day-chips";
import { loadEvents, syncTripHolidays } from "@/lib/server/events";
import { shiftIso } from "@/lib/dates";

/** Holidays and the count of other events per date, for the day headers. Syncs holidays (throttled); before 031 it's empty. */
async function eventsByDate(supabase: SectionContext["supabase"], userId: string, tripId: string): Promise<Record<string, DayEvents>> {
  try {
    await syncTripHolidays(supabase, userId, tripId).catch(() => null);
    const { events } = await loadEvents(supabase, { tripIds: [tripId] });
    const out: Record<string, DayEvents> = {};
    for (const e of events) {
      if (e.status === "dismissed") continue;
      for (let d = e.startDate; d <= (e.endDate ?? e.startDate); d = shiftIso(d, 1)) {
        const slot = (out[d] ??= { holidays: [], count: 0 });
        if (e.category === "holiday") slot.holidays.push(e.title);
        else slot.count += 1;
        if (d >= shiftIso(e.startDate, 60)) break;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function ItinerarySection({ supabase, scope, tripIds, showTripName, country, day }: SectionContext & { showTripName: boolean; country?: string | string[]; day?: string | string[] }) {
  // Rates come from a cached service and never hold the page up for long; without them costs in other currencies are left out.
  const [g, rates] = await Promise.all([loadGraph(supabase, scope.trips, tripIds, { days: true, places: true, bookings: true, expenses: true }), getRates(scope.baseCurrency).catch(() => null)]);
  const requested = typeof country === "string" ? country : null;
  const selected =
    g.countries.find((c) => c.id === requested) ??
    g.countries.find((c) => c.display === "ongoing") ??
    g.countries.find((c) => g.days.some((d) => d.trip_country_id === c.id)) ??
    g.countries[0] ??
    null;
  const days = selected ? g.days.filter((d) => d.trip_country_id === selected.id) : [];
  const dayIds = new Set(days.map((d) => d.id));
  const cities = selected ? g.cities.filter((c) => c.trip_country_id === selected.id) : [];
  const cityIds = new Set(cities.map((c) => c.id));
  // Days on which I arrive at a stop with a big time shift get a soft "light first day" banner.
  const shiftDayIds = selected
    ? tripRoute(selected.trip_id, g.countries, g.cities, scope.settings)
        .legs.filter((l) => l.tripCountryId === selected.id && l.jetlag && Math.abs(l.jetlag.shift) >= JETLAG_STRONG_HOURS)
        .map((l) => days.find((d) => l.arrive && d.date === l.arrive) ?? (l.toKind === "city" ? days.find((d) => d.city_id === l.toId) : days[0]))
        .flatMap((d) => (d ? [d.id] : []))
    : [];
  const bookings = selected ? g.bookings.filter((b) => b.trip_country_id === selected.id || (b.trip_id === selected.trip_id && !b.trip_country_id)) : [];
  // A date two consecutive cities share is a travel day; the day card names both.
  const travel: Record<string, { label: string; fromId: string; toId: string }> = {};
  if (selected) {
    const tripCountries = g.countries.filter((c) => c.trip_id === selected.trip_id);
    const stops = buildStops(tripCountries, g.cities.filter((c) => tripCountries.some((tc) => tc.id === c.trip_country_id)));
    for (const [date, t] of travelDays(stops.map((s) => ({ id: s.id, name: s.name, arrive: s.arrive, depart: s.depart })))) travel[date] = { label: travelDayLabel(t), fromId: t.from.id, toId: t.to.id };
  }
  const initialDayId = typeof day === "string" ? day : null;
  const dayEvents = selected ? await eventsByDate(supabase, scope.userId, selected.trip_id) : {};
  const withDays = new Set(g.days.map((d) => d.trip_country_id));
  return (
    <ItineraryPlanner
      // Another country or a link to a day starts the view over: open days and the city filter belong to what was on screen.
      key={`${selected?.id}:${initialDayId}`}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag, trip_id: c.trip_id, trip_title: c.trip_title, hasDays: withDays.has(c.id) }))}
      country={selected}
      days={days}
      items={g.items.filter((i) => dayIds.has(i.day_id))}
      cities={cities}
      places={g.places.filter((p) => cityIds.has(p.city_id))}
      bookings={bookings}
      shiftDayIds={shiftDayIds}
      travel={travel}
      expenses={selected ? g.expenses.filter((e) => e.category === "food" && e.kind === "planned" && e.city_id && cityIds.has(e.city_id)).map((e) => ({ category: e.category, city_id: e.city_id, kind: e.kind, amount_base: e.amount_base })) : []}
      baseCurrency={scope.baseCurrency}
      rates={rates}
      initialDayId={initialDayId}
      showTripName={showTripName}
      dayEvents={dayEvents}
    />
  );
}
