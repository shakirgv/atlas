import { PackingView } from "@/components/packing/packing-view";
import type { SectionContext } from "./bookings-section";

export async function PackingSection({ supabase, scope, tripId }: Omit<SectionContext, "tripIds"> & { tripId: string | null }) {
  const trip = scope.trips.find((t) => t.id === tripId) ?? null;
  const [items, templates] = trip
    ? await Promise.all([
        supabase.from("packing_items").select("*").eq("trip_id", trip.id).order("order_index"),
        supabase.from("packing_templates").select("*").order("created_at", { ascending: false }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  return (
    <PackingView
      key={trip?.id}
      trip={trip ? { id: trip.id, title: trip.title } : null}
      trips={scope.trips.map((t) => ({ id: t.id, title: t.title }))}
      items={items.data ?? []}
      templates={(templates.data ?? []).map((t) => ({ id: t.id, name: t.name, items: (Array.isArray(t.items) ? t.items : []) as { label: string; category: string }[] }))}
      missingTable={Boolean(items.error)}
    />
  );
}
