import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { AssistantPage } from "@/components/ai/assistant-page";

export const metadata: Metadata = { title: "Atlas AI" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await getScope();
  const sp = await searchParams;
  const c = typeof sp.c === "string" && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Assistant" title="Atlas AI" description="Plans, checks and drafts from your own data. Every change waits for your OK." />
      <AssistantPage initialId={c} />
    </div>
  );
}
