import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PublicPlanView } from "@/components/share/plan-view";
import { APP_NAME } from "@/lib/config";
import { loadPlanShare } from "@/lib/server/plan-share-data";
import { countView } from "@/lib/server/share-data";

export async function generateMetadata({ params }: PageProps<"/share/[token]">): Promise<Metadata> {
  const { token } = await params;
  const found = await loadPlanShare(token);
  return { title: found ? { absolute: `${found.view.title} · ${APP_NAME}` } : "Not found", robots: { index: false, follow: false } };
}

/** The public plan of one trip. Unknown, switched off and replaced tokens all get the same plain 404. */
export default async function PlanSharePage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  const found = await loadPlanShare(token);
  if (!found) notFound();
  // Set by the proxy for real GET page loads only.
  if ((await headers()).get("x-share-count") === "1") await countView(found.share);
  return <PublicPlanView view={found.view} coverSrc={found.coverPath ? `/share/${token}/cover` : null} attribution={found.attribution} />;
}
