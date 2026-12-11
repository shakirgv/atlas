"use client";
import { useTranslations } from "next-intl";
import { Camera, FileText, Globe, Image as ImageIcon, MapPin, Music2, NotebookPen, Plane, SquarePlay } from "lucide-react";
import type { InspirationSource } from "@/lib/inspiration/model";
import { itemTitle, sourceName, type CityOption, type InspirationItemView, type SuggestionView, type TripOption } from "@/lib/inspiration/view";
import { cn } from "@/lib/utils";
import { SuggestionChips } from "./suggestion-list";

export function SourceIcon({ item, className }: { item: Pick<InspirationItemView, "type" | "source">; className?: string }) {
  if (item.type === "screenshot") return <ImageIcon className={className} />;
  if (item.type === "note") return <NotebookPen className={className} />;
  const icons: Record<InspirationSource, typeof Globe> = { youtube: SquarePlay, tiktok: Music2, instagram: Camera, article: FileText, other: Globe };
  const Icon = icons[item.source];
  return <Icon className={className} />;
}

export function InspirationCard({ item, suggestions, trip, city, onOpen }: { item: InspirationItemView; suggestions: SuggestionView[]; trip: TripOption | null; city: CityOption | null; onOpen: () => void }) {
  const tx = useTranslations();
  const text = item.type === "note" ? item.note : (item.note ?? item.caption);
  const pending = suggestions.filter((s) => s.status === "pending").length;
  return (
    <article className={cn("group overflow-hidden rounded-[16px] border border-border bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-shadow hover:shadow-md", item.status === "archived" && "opacity-70")}>
      <button type="button" onClick={onOpen} className="block w-full text-start focus-visible:outline-2 focus-visible:outline-accent" aria-label={tx("inspiration.openItem", { title: itemTitle(item) })}>
        {item.thumbUrl ? (
          <img src={item.thumbUrl} alt="" loading="lazy" className="max-h-80 w-full bg-surface-2 object-cover" />
        ) : null}
        <div className="flex flex-col gap-2 p-3.5">
          <div className="flex items-center gap-1.5 text-[12px] text-muted">
            <SourceIcon item={item} className="size-3.5" />
            <span className="truncate">{sourceName(item)}</span>
            {item.author ? <span className="truncate">· {item.author}</span> : null}
            <span className="ms-auto flex shrink-0 items-center gap-1">
              {item.status === "new" ? <span className="size-2 rounded-full bg-accent" title={tx("inspiration.statuses.new")} aria-label={tx("inspiration.statuses.new")} /> : <span className="capitalize">{item.status}</span>}
            </span>
          </div>
          <h3 className="line-clamp-2 font-semibold leading-snug">{itemTitle(item)}</h3>
          {text ? <p className="line-clamp-2 text-[13px] text-ink/75">{text}</p> : null}
          {item.meta.hint && !item.caption ? <p className="line-clamp-2 text-[12px] text-muted">{item.meta.hint}</p> : null}
          <SuggestionChips list={suggestions} />
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {pending ? <span className="rounded-full bg-accent px-2 py-0.5 font-medium text-white">{tx("inspiration.toReview", { count: pending })}</span> : null}
            {trip ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 font-medium">
                <Plane className="size-3" />
                {trip.title}
              </span>
            ) : null}
            {city ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 font-medium">
                <MapPin className="size-3" />
                {city.name}
              </span>
            ) : null}
            {item.tags.map((t) => (
              <span key={t} className="rounded-full bg-ink/5 px-2 py-0.5 text-muted">
                #{t}
              </span>
            ))}
          </div>
        </div>
      </button>
    </article>
  );
}
