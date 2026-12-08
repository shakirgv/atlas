import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { LanguageOverview } from "@/components/language/language-overview";
import { LanguageMigrationMissing, loadLanguageData } from "@/lib/server/language";
import { MIGRATION_010 } from "@/actions/_util";
import { DatabaseZap } from "lucide-react";

export const metadata: Metadata = { title: "Language" };

export default async function LanguagePage() {
  const { supabase, scope } = await getScope();
  const header = <PageHeader eyebrow="Learn" title="Language" description="One phrasebook per language, flashcards, the alphabet and conversation practice for your trips." />;
  const data = await loadLanguageData(supabase, { trips: scope.trips, tz: scope.settings?.home_timezone }).catch((e) => {
    if (e instanceof LanguageMigrationMissing) return null;
    throw e;
  });
  return (
    <div className="flex flex-col">
      {header}
      {data ? <LanguageOverview languages={data.languages} today={data.today} /> : <EmptyState icon={DatabaseZap} title="One more SQL step" description={MIGRATION_010} />}
    </div>
  );
}
