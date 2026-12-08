import { loadGraph } from "@/lib/data";
import type { getScope } from "@/lib/scope";
import { BookingsView } from "@/components/bookings/bookings-view";

export type SectionContext = Awaited<ReturnType<typeof getScope>> & { tripIds: string[] };

export async function BookingsSection({ supabase, scope, tripIds }: SectionContext) {
  const g = await loadGraph(supabase, scope.trips, tripIds, { bookings: true, documents: true });
  const { error } = await supabase.from("bookings").select("id", { head: true, count: "exact" }).limit(1);
  return (
    <BookingsView
      bookings={g.bookings}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag }))}
      cities={g.cities.map((c) => ({ id: c.id, name: c.name }))}
      documents={g.documents.map((d) => ({ id: d.id, title: d.title }))}
      missingTable={Boolean(error)}
    />
  );
}
