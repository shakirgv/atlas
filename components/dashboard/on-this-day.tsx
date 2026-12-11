"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, History, ImageIcon } from "lucide-react";
import { yearsAgoLabel, type OnThisDayItem } from "@/lib/recap";
import { todayIso } from "@/lib/dates";
import type { PhotoView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PhotoLightbox } from "@/components/photos/photo-grid";

/** "1 year ago today", or "2 years ago" when it was the day before or after. */
export function onThisDayLabel(i: Pick<OnThisDayItem, "yearsAgo" | "date">, today = todayIso()) {
  return `${yearsAgoLabel(i.yearsAgo)}${i.date.slice(5, 10) === today.slice(5, 10) ? " today" : ""}`;
}

/**
 * Memories and photos from this date in past years, one at a time with its cover photo. With several,
 * arrows and dots step through them. With nothing to show, it isn't there at all.
 */
export function OnThisDay({ items }: { items: OnThisDayItem[] }) {
  const t = useTranslations();
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(-1);
  const photos = items.flatMap((i) => (i.kind === "photo" ? [{ id: i.id, url: i.url, thumb_url: i.thumbUrl, caption: i.caption, taken_at: i.date } as PhotoView] : []));
  if (!items.length) return null;
  const i = items[Math.min(index, items.length - 1)]!;
  const step = (d: number) => setIndex((x) => (x + d + items.length) % items.length);

  const body = (
    <>
      <span className="relative block aspect-[16/10] overflow-hidden rounded-xl bg-surface-2">
        {i.thumbUrl ? <img src={i.thumbUrl} alt="" className="size-full object-cover" loading="lazy" /> : <ImageIcon className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-muted" />}
      </span>
      <span className="mt-3 block text-xs font-medium text-accent">{[onThisDayLabel(i), i.place].filter(Boolean).join(" · ")}</span>
      <span className="mt-0.5 block truncate text-[17px] font-semibold">{i.title}</span>
    </>
  );

  return (
    <section className="card flex h-full flex-col p-5" aria-label={t("dashboard.onThisDay")} aria-roledescription={items.length > 1 ? "carousel" : undefined}>
      <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
        <History className="size-5 text-accent" /> {t("dashboard.onThisDay")}
        {items.length > 1 && (
          <span className="ms-auto flex gap-1">
            <button type="button" onClick={() => step(-1)} aria-label={t("dashboard.onThisDayPrevious")} className="grid size-8 place-items-center rounded-full text-muted hover:bg-ink/5">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label={t("dashboard.onThisDayNext")} className="grid size-8 place-items-center rounded-full text-muted hover:bg-ink/5">
              <ChevronRight className="size-4" />
            </button>
          </span>
        )}
      </h2>
      <div aria-live="polite">
        {i.kind === "memory" ? (
          <Link href={`/memories?focus=${i.id}&trip=all`} className="block rounded-xl">
            {body}
          </Link>
        ) : (
          <button type="button" onClick={() => setViewer(photos.findIndex((p) => p.id === i.id))} className="block w-full text-start">
            {body}
          </button>
        )}
      </div>
      {items.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5">
          {items.map((x, k) => (
            <button key={`${x.kind}-${x.id}`} type="button" onClick={() => setIndex(k)} aria-label={t("dashboard.onThisDayShow", { number: k + 1, total: items.length })} aria-current={k === index} className={cn("size-2 rounded-full", k === index ? "bg-accent" : "bg-ink/15")} />
          ))}
        </div>
      )}
      {photos.length > 0 && <PhotoLightbox photos={photos} index={viewer} onClose={() => setViewer(-1)} />}
    </section>
  );
}
