import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { LanguageOverview } from "@/components/language/language-overview";
import { LanguageMigrationMissing, loadLanguageData } from "@/lib/server/language";
import { MIGRATION_010 } from "@/actions/_util";
import { DatabaseZap } from "lucide-react";

export const metadata: Metadata = { get title() { return tr("language.title"); } };

export default async function LanguagePage() {
  const t = await getTranslations();
  const { supabase, scope } = await getScope();
  const header = <PageHeader eyebrow={t("nav.groupLearn")} title={t("language.title")} description={t("language.subtitle")} />;
  const data = await loadLanguageData(supabase, { trips: scope.trips, tz: scope.settings?.home_timezone }).catch((e) => {
    if (e instanceof LanguageMigrationMissing) return null;
    throw e;
  });
  return (
    <div className="flex flex-col">
      {header}
      {data ? <LanguageOverview languages={data.languages} today={data.today} /> : <EmptyState icon={DatabaseZap} title={t("errors.sqlStepTitle")} description={MIGRATION_010()} />}
    </div>
  );
}
