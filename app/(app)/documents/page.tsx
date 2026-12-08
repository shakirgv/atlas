import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { DocumentsSection } from "@/components/sections/documents-section";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const sp = await searchParams;
  const ctx = await getScope();
  return <DocumentsSection {...ctx} tripIds={ctx.scope.tripIds} showTrip={ctx.scope.isAll} openId={sp.open} tab={sp.tab} />;
}
