import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Lightbulb, Plus } from "lucide-react";
import type { InspirationItemView, SuggestionView } from "@/lib/inspiration/view";
import { SectionTitle } from "@/components/common/page-header";
import { itemTitle, sourceName } from "@/lib/inspiration/view";
import { SourceIcon } from "./inspiration-card";

/** "Inspiration (N)" on a city or trip page: the items saved for it, each opening on the board. */
export function InspirationStrip({ items, suggestions, filter }: { items: InspirationItemView[]; suggestions: SuggestionView[]; filter: { trip?: string; city?: string } }) {
  const t = useTranslations();
  const live = items.filter((i) => i.status !== "archived");
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <section aria-labelledby="inspiration-title">
      <SectionTitle
        action={
          <Link href={`/inspiration${query ? `?${query}` : ""}`} className="text-sm font-medium text-accent hover:underline">
            {live.length ? t("inspiration.seeAll") : t("inspiration.openBoard")}
          </Link>
        }
      >
        <span id="inspiration-title">{t("inspiration.stripTitle", { count: live.length })}</span>
      </SectionTitle>
      {live.length ? (
        <ul className="flex flex-col gap-2">
          {live.slice(0, 5).map((i) => {
            const pending = suggestions.filter((s) => s.itemId === i.id && s.status === "pending").length;
            return (
              <li key={i.id}>
                <Link href={`/inspiration?open=${i.id}`} className="flex items-center gap-3 rounded-[12px] border border-border bg-surface p-2 transition-colors hover:bg-surface-2">
                  {i.thumbUrl ? (
                    <img src={i.thumbUrl} alt="" loading="lazy" className="size-12 shrink-0 rounded-[8px] object-cover" />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-[8px] bg-accent-soft text-accent">
                      <SourceIcon item={i} className="size-5" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-sm font-medium">{itemTitle(i)}</span>
                    <span className="block text-[12px] text-muted">
                      {sourceName(i)}
                      {pending ? ` · ${tr("inspiration.toReview", { count: pending })}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Link href={`/inspiration${query ? `?${query}` : ""}`} className="flex items-center gap-2 rounded-[12px] border border-dashed border-border p-3 text-sm text-muted hover:text-ink">
          <Lightbulb className="size-4" />
          {t("inspiration.inspirationStrip.saveVideosArticlesScreenshotsHere")}
          <Plus className="ml-auto size-4" />
        </Link>
      )}
    </section>
  );
}
