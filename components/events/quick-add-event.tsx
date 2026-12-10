"use client";
import { useWorkspace } from "@/components/shell/workspace";
import { EventDialog, type EventCity } from "./event-dialog";

/** "Event" in Quick add: the Add event dialog over the cities of the trips in view. */
export function QuickAddEvent({ onClose, cityId }: { onClose: () => void; cityId?: string }) {
  const ws = useWorkspace();
  const countries = new Map(ws.countries.map((c) => [c.id, c]));
  const titles = new Map(ws.trips.map((t) => [t.id, t.title]));
  const cities: EventCity[] = ws.cities.flatMap((c) => {
    const country = countries.get(c.trip_country_id);
    return country ? [{ id: c.id, name: c.name, tripId: country.trip_id, tripTitle: titles.get(country.trip_id) ?? "", countryCode: c.country_code, lat: c.lat, lng: c.lng }] : [];
  });
  return <EventDialog open onOpenChange={(o) => !o && onClose()} event={null} cities={cities} defaults={{ cityId: cityId ?? null }} />;
}
