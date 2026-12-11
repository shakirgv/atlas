import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { loadMapData } from "@/lib/map-data";
import { MapExplorer } from "@/components/map/map-explorer";
import { countryAnchor } from "@/lib/countries";
import { photoBadges } from "@/lib/photo-pins";
import { loadPhotoPins } from "@/lib/server/photo-pins";
import type { PosterPhoto } from "@/lib/map-trips";

export const metadata: Metadata = { get title() { return tr("nav.worldMap"); } };

/** Photos a poster can pick from, per trip. */
const POSTER_PHOTOS = 40;

export default async function MapPage() {
  const { supabase, scope } = await getScope();
  // Every trip loads: the map switches between "This trip" and "All time" in the browser.
  const allIds = scope.trips.map((t) => t.id);
  const [map, g] = await Promise.all([loadMapData(supabase, scope), loadGraph(supabase, scope.trips, allIds, { memories: true, places: true })]);
  const { pins, unlocated } = await loadPhotoPins(supabase, g);
  const badges = photoBadges(pins, g.cities, g.countries.map((c) => ({ id: c.id, name: c.name, anchor: countryAnchor(c.code) as [number, number] | null })));
  const photos = new Map<string, PosterPhoto[]>();
  for (const p of [...pins, ...unlocated]) {
    const url = p.photo.url;
    if (!p.tripId || !url) continue;
    const list = photos.get(p.tripId) ?? [];
    if (list.length < POSTER_PHOTOS) list.push({ id: p.photo.id, url, thumb: p.photo.thumb_url ?? url });
    photos.set(p.tripId, list);
  }
  const trips = map.trips.map((t) => ({ ...t, photos: photos.get(t.id) ?? [] }));
  return <MapExplorer trips={trips} activeTripId={scope.activeTrip?.id ?? null} photoBadges={badges} />;
}
