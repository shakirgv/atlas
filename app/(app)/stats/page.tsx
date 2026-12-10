import type { Metadata } from "next";
import { todayIso } from "@/lib/dates";
import { getScope } from "@/lib/scope";
import { loadRecapYears } from "@/lib/server/recap";
import { loadStatsInput } from "@/lib/server/stats-input";
import { StatsView } from "@/components/stats/stats-view";

export const metadata: Metadata = { title: "Travel Stats" };

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const { supabase, scope } = await getScope();
  const [{ input, year, hasTrips }, recapYears] = await Promise.all([loadStatsInput((await searchParams).year), loadRecapYears(supabase, scope.trips.filter((t) => !t.is_sample), todayIso())]);
  return <StatsView input={input} initialYear={year} hasTrips={hasTrips} recapYears={recapYears} />;
}
