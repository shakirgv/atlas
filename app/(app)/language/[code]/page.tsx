import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DatabaseZap } from "lucide-react";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { LanguageDetail } from "@/components/language/language-detail";
import { LanguageMigrationMissing, loadLanguage } from "@/lib/server/language";
import { languageMeta } from "@/lib/language/catalog";
import { languageAiOn } from "@/lib/server/language-ai";
import { MIGRATION_010 } from "@/actions/_util";

export async function generateMetadata({ params }: PageProps<"/language/[code]">): Promise<Metadata> {
  const { code } = await params;
  return { title: languageMeta(code)?.name ?? tr("language.title") };
}

export default async function LanguageCodePage({ params, searchParams }: PageProps<"/language/[code]">) {
  const t = await getTranslations();
  const { code } = await params;
  const sp = await searchParams;
  const meta = languageMeta(code);
  if (!meta) notFound();
  const { supabase, scope } = await getScope();
  const load = () =>
    loadLanguage(supabase, code, scope.settings?.home_timezone).catch((e) => {
      if (e instanceof LanguageMigrationMissing) return null;
      throw e;
    });
  let data = await load();
  if (!data) return <EmptyState icon={DatabaseZap} title={t("errors.sqlStepTitle")} description={MIGRATION_010()} />;
  if (!data.language) {
    // Opened from a link (country page, dashboard) before the language was added.
    await supabase.from("languages").upsert({ code, name: meta.name, script: meta.script }, { onConflict: "user_id,code", ignoreDuplicates: true });
    data = await load();
  }
  if (!data?.language) notFound();
  const tab = typeof sp.tab === "string" && ["phrases", "cards", "alphabet", "practice"].includes(sp.tab) ? sp.tab : "phrases";
  const aiOn = await languageAiOn(supabase);
  return (
    <div className="flex flex-col">
      <PageHeader eyebrow={t("language.title")} title={meta.name} description={t("pages.language.phrasesScript", { phrasesCount: data.phrases.length, script: meta.script })} />
      <LanguageDetail language={data.language} phrases={data.phrases} cards={data.cards} settings={data.settings} newStartedToday={data.newStartedToday} aiOn={aiOn} tab={tab} />
    </div>
  );
}
