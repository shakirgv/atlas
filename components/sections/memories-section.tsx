import { loadGraph } from "@/lib/data";
import { parseFilters } from "@/lib/memory-filters";
import { MemoriesView } from "@/components/memories/memories-view";
import type { SectionContext } from "./bookings-section";

type Query = Parameters<typeof parseFilters>[0];

export async function MemoriesSection({ supabase, scope, tripIds, query, tab }: SectionContext & { query: Query; tab?: string | string[] }) {
  const g = await loadGraph(supabase, scope.trips, tripIds, { memories: true, places: true, days: true });
  const focus = (query as Record<string, string | string[] | undefined>).focus;
  return (
    <MemoriesView
      memories={g.memories}
      countries={g.countries.map((c) => ({ id: c.id, code: c.code, name: c.name, flag: c.flag }))}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name, trip_country_id: c.trip_country_id, lat: c.lat, lng: c.lng }))}
      places={g.places.map((p) => ({ id: p.id, name: p.name, city_id: p.city_id, lat: p.lat, lng: p.lng }))}
      days={g.days.map((d) => ({ id: d.id, trip_country_id: d.trip_country_id, day_number: d.day_number, date: d.date, city_id: d.city_id, title: d.title }))}
      focus={typeof focus === "string" ? focus : null}
      initialTab={typeof tab === "string" ? tab : "timeline"}
      initialFilters={parseFilters(query)}
    />
  );
}
