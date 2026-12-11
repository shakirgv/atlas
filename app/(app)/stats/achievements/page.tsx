import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { loadStatsInput } from "@/lib/server/stats-input";
import { AchievementsView } from "@/components/stats/achievements-view";

export const metadata: Metadata = { get title() { return tr("achievements.title"); } };

export default async function AchievementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { input, year } = await loadStatsInput((await searchParams).year);
  return <AchievementsView input={input} initialYear={year} />;
}
