import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadGraph } from "@/lib/data";
import { pathDistanceKm } from "@/lib/geo";
import { parseJournalOptions } from "@/lib/journal";
import { coverFirst } from "@/lib/memory-checks";
import { routePoints } from "@/lib/route-map";
import { getScope } from "@/lib/scope";
import { placeOnDate, spanDays } from "@/lib/stay";
import { TripJournal } from "@/components/memories/trip-journal";

export const metadata: Metadata = { get title() { return tr("memories.journal.pageTitle"); } };

/** The trip's memories as a printable photo book. "Save as PDF" in the print dialog makes the file. */
export default async function TripJournalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase, scope } = await getScope();
  const trip = scope.trips.find((t) => t.id === id);
  if (!trip) notFound();
  const g = await loadGraph(supabase, scope.trips, [id], { memories: true });
  const countries = g.countries.filter((c) => c.trip_id === id);
  const cities = g.cities.filter((c) => countries.some((x) => x.id === c.trip_country_id));
  const memories = g.memories.filter((m) => m.trip_id === id).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  const entries = memories.map((memory) => {
    const where = placeOnDate(memory.date, id, countries, cities);
    return { memory, dayNumber: where.day, city: cities.find((c) => c.id === memory.city_id)?.name ?? null };
  });
  const points = routePoints(countries, cities);
  const start = trip.start_date ?? countries.map((c) => c.arrive_date).filter(Boolean).sort()[0] ?? null;
  const end = trip.end_date ?? countries.map((c) => c.depart_date).filter(Boolean).sort().at(-1) ?? null;
  const firstCover = memories.flatMap((m) => coverFirst(m.photos, m.cover_photo_id).slice(0, 1))[0];
  return (
    <TripJournal
      trip={{ id, title: trip.title, description: trip.description, start_date: start, end_date: end }}
      coverUrl={g.trips.find((t) => t.id === id)?.cover_url ?? firstCover?.url ?? null}
      entries={entries}
      points={points}
      codes={countries.map((c) => c.code)}
      stats={{ countries: new Set(countries.map((c) => c.code)).size, cities: new Set(cities.map((c) => c.name)).size, days: spanDays(start, end), km: pathDistanceKm(points) }}
      options={parseJournalOptions(query)}
    />
  );
}
