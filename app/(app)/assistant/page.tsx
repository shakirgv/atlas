import { getTranslations } from "next-intl/server";
import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { AssistantPage } from "@/components/ai/assistant-page";

export const metadata: Metadata = { get title() { return tr("assistant.name"); } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations();
  await getScope();
  const sp = await searchParams;
  const c = typeof sp.c === "string" && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={t("pageTitles.assistant")} title={t("assistant.name")} description={t("assistant.subtitle")} />
      <AssistantPage initialId={c} />
    </div>
  );
}
