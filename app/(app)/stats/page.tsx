import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { todayIso } from "@/lib/dates";
import { getScope } from "@/lib/scope";
import { loadRecapYears } from "@/lib/server/recap";
import { loadStatsInput } from "@/lib/server/stats-input";
import { loadCollections } from "@/lib/server/collections";
import { StatsView } from "@/components/stats/stats-view";
import { CollectionsView } from "@/components/stats/collections-view";
import { StatsTabs } from "@/components/stats/stats-tabs";

export const metadata: Metadata = { get title() { return tr("nav.travelStats"); } };

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const sp = await searchParams;
  if (sp.tab === "collections") {
    const data = await loadCollections();
    return <CollectionsView data={data} tabs={<StatsTabs active="collections" />} />;
  }
  const { supabase, scope } = await getScope();
  const [{ input, year, hasTrips }, recapYears] = await Promise.all([loadStatsInput(sp.year), loadRecapYears(supabase, scope.trips.filter((t) => !t.is_sample), todayIso())]);
  return <StatsView input={input} initialYear={year} hasTrips={hasTrips} recapYears={recapYears} tabs={<StatsTabs active="overview" />} />;
}
