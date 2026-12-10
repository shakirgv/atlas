import { loadGraph } from "@/lib/data";
import { parseFilters } from "@/lib/memory-filters";
import { loadPromptDays } from "@/lib/server/memory-prompt";
import { MemoriesView } from "@/components/memories/memories-view";
import type { SectionContext } from "./bookings-section";

type Query = Parameters<typeof parseFilters>[0];

/**
 * The Memories page loads every trip's memories, so "All trips" is one click away, and starts on the
 * sidebar's trip (`allTrips`). Inside a trip page only that trip's memories are loaded.
 */
export async function MemoriesSection({ supabase, scope, tripIds, query, tab, allTrips = false }: SectionContext & { query: Query; tab?: string | string[]; allTrips?: boolean }) {
  const ids = allTrips ? scope.trips.map((t) => t.id) : tripIds;
  const defaultTrip = allTrips ? (scope.isAll ? "" : (scope.activeTrip?.id ?? "")) : tripIds.length === 1 ? tripIds[0]! : "";
  const [g, promptDays] = await Promise.all([loadGraph(supabase, scope.trips, ids, { memories: true, drafts: true, places: true, days: true }), loadPromptDays(supabase, scope.trips.filter((t) => ids.includes(t.id)))]);
  const focus = (query as Record<string, string | string[] | undefined>).focus;
  const trips = scope.trips.filter((t) => ids.includes(t.id));
  return (
    <MemoriesView
      memories={g.memories}
      countries={g.countries.map((c) => ({ id: c.id, code: c.code, name: c.name, flag: c.flag }))}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name, trip_country_id: c.trip_country_id, lat: c.lat, lng: c.lng, arrive_date: c.arrive_date, depart_date: c.depart_date }))}
      places={g.places.map((p) => ({ id: p.id, name: p.name, city_id: p.city_id, lat: p.lat, lng: p.lng }))}
      days={g.days.map((d) => ({ id: d.id, trip_country_id: d.trip_country_id, day_number: d.day_number, date: d.date, city_id: d.city_id, title: d.title }))}
      trips={trips.map((t) => {
        const own = g.countries.filter((c) => c.trip_id === t.id);
        return { id: t.id, title: t.title, start: t.start_date ?? own.map((c) => c.arrive_date).filter(Boolean).sort()[0] ?? null, end: t.end_date ?? own.map((c) => c.depart_date).filter(Boolean).sort().at(-1) ?? null };
      })}
      defaultTrip={defaultTrip}
      promptDays={promptDays}
      focus={typeof focus === "string" ? focus : null}
      initialTab={typeof tab === "string" ? tab : "timeline"}
      initialFilters={parseFilters(query, defaultTrip)}
    />
  );
}
