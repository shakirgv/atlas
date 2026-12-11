import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PublicPlanView } from "@/components/share/plan-view";
import { APP_NAME } from "@/lib/config";
import { loadPlanShare } from "@/lib/server/plan-share-data";
import { loadPackingShare } from "@/lib/server/packing-share-data";
import { PublicPackingList } from "@/components/share/packing-view";
import { countView } from "@/lib/server/share-data";

export async function generateMetadata({ params }: PageProps<"/share/[token]">): Promise<Metadata> {
  const { token } = await params;
  const packing = await loadPackingShare(token);
  if (packing) return { title: { absolute: `${packing.view.title}: ${packing.view.subtitle.toLowerCase()} · ${APP_NAME}` }, robots: { index: false, follow: false } };
  const found = await loadPlanShare(token);
  return { title: found ? { absolute: `${found.view.title} · ${APP_NAME}` } : tr("errors.notFound"), robots: { index: false, follow: false } };
}

/** The public plan of one trip. Unknown, switched off and replaced tokens all get the same plain 404. */
export default async function PlanSharePage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  // A packing list link opens the read-only list.
  const packing = await loadPackingShare(token);
  if (packing) {
    if ((await headers()).get("x-share-count") === "1") await countView(packing.share);
    return <PublicPackingList view={packing.view} />;
  }
  const found = await loadPlanShare(token);
  if (!found) notFound();
  // Set by the proxy for real GET page loads only.
  if ((await headers()).get("x-share-count") === "1") await countView(found.share);
  return <PublicPlanView view={found.view} coverSrc={found.coverPath ? `/share/${token}/cover` : null} attribution={found.attribution} />;
}
