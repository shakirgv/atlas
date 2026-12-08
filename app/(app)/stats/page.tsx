import type { Metadata } from "next";
import { loadStatsInput } from "@/lib/server/stats-input";
import { StatsView } from "@/components/stats/stats-view";

export const metadata: Metadata = { title: "Travel Stats" };

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const { input, year, hasTrips } = await loadStatsInput((await searchParams).year);
  return <StatsView input={input} initialYear={year} hasTrips={hasTrips} />;
}
