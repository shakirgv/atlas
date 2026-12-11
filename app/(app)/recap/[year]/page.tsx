import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { computeStory, recapYears } from "@/lib/recap";
import { getScope } from "@/lib/scope";
import { loadRecapInput } from "@/lib/server/recap";
import { RecapView } from "@/components/recap/recap-view";
import { RecapShareButton } from "@/components/share/share-button";

export const metadata: Metadata = { get title() { return tr("pageTitles.recap"); } };

export default async function RecapPage({ params }: PageProps<"/recap/[year]">) {
  const { year } = await params;
  // "All time" was a recap once; the recap is a year now.
  if (year === "all") redirect("/recap");
  if (!/^\d{4}$/.test(year)) notFound();
  const { supabase, scope } = await getScope();
  // Sample trips are a demo: never part of your story.
  const input = await loadRecapInput(supabase, { ...scope, trips: scope.trips.filter((t) => !t.is_sample) });
  const years = recapYears(input);
  const story = computeStory(input, Number(year));
  return <RecapView story={story} years={years} speed={input.prefs.speed} share={story.slides.length ? <RecapShareButton story={story} moneyAllowed={input.prefs.includeMoney} /> : null} />;
}
