import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { loadLanguage } from "@/lib/server/language";
import { PrintPhrases } from "@/components/language/print-phrases";

export const metadata: Metadata = { get title() { return tr("pageTitles.phraseSheet"); } };

export default async function PrintPhrasesPage({ params }: PageProps<"/language/[code]/print">) {
  const { code } = await params;
  const { supabase, scope } = await getScope();
  const data = await loadLanguage(supabase, code, scope.settings?.home_timezone);
  if (!data.language) notFound();
  return <PrintPhrases language={data.language} phrases={data.phrases} />;
}
