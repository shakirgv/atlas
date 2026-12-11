import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { DatabaseZap } from "lucide-react";
import { getScope } from "@/lib/scope";
import { loadInspiration, loadTripCities, MIGRATION_031 } from "@/lib/server/inspiration";
import { hasApiKey, loadAiSettings } from "@/lib/ai/settings";
import { firstUrl } from "@/lib/inspiration/model";
import type { PlaceOption, TripOption } from "@/lib/inspiration/view";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { InspirationBoard } from "@/components/inspiration/inspiration-board";

export const metadata: Metadata = { get title() { return tr("inspiration.title"); } };

/** Saving reads the link (up to 10 s) and AI extraction can take a while longer. */
export const maxDuration = 60;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

export default async function InspirationPage({ searchParams }: PageProps<"/inspiration">) {
  const tx = await getTranslations();
  const query = await searchParams;
  const { supabase, scope } = await getScope();
  const [data, cities, places, ai] = await Promise.all([
    loadInspiration(supabase),
    loadTripCities(supabase),
    supabase.from("places").select("id, name, city_id, cities(name)").order("name").limit(10000),
    loadAiSettings(supabase).catch(() => null),
  ]);
  if (data.missing) {
    return (
      <>
        <PageHeader title={tx("inspiration.title")} />
        <EmptyState icon={DatabaseZap} title={tx("inspiration.migrationTitle")} description={MIGRATION_031()} />
      </>
    );
  }
  const trips: TripOption[] = scope.trips.filter((t) => !t.is_sample).map((t) => ({ id: t.id, title: t.title, start: t.start_date, end: t.end_date, dream: t.status === "dreaming" }));
  const placeOptions: PlaceOption[] = ((places.data ?? []) as unknown as { id: string; name: string; city_id: string; cities: { name: string } | null }[]).map((p) => ({ id: p.id, name: p.name, cityId: p.city_id, cityName: p.cities?.name ?? null }));
  // The Android share sheet (PWA share target) and the bookmarklet open this page with the link in the address.
  const sharedText = one(query.text);
  const sharedUrl = one(query.url) ?? firstUrl(sharedText);
  const share = sharedUrl || sharedText ? { url: sharedUrl, title: one(query.title), text: sharedText && sharedText !== sharedUrl ? sharedText : null } : null;
  return (
    <InspirationBoard
      items={data.items}
      suggestions={data.suggestions}
      boards={data.boards}
      trips={trips}
      cities={cities.map((c) => ({ id: c.id, name: c.name, countryCode: c.countryCode, tripId: c.tripId, tripTitle: c.tripTitle, lat: c.lat, lng: c.lng }))}
      places={placeOptions}
      aiReady={Boolean(ai && hasApiKey() && ai.features.inspiration)}
      share={share}
      initial={{ openId: one(query.open), trip: one(query.trip), city: one(query.city) }}
    />
  );
}
