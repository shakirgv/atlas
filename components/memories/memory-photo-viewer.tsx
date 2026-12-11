"use client";
import { useTranslations } from "next-intl";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import { useMemo, useState, useTransition } from "react";
import Lightbox from "yet-another-react-lightbox";
import Captions from "yet-another-react-lightbox/plugins/captions";
import Download from "yet-another-react-lightbox/plugins/download";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import { ArrowUpRight, CalendarDays, Heart, MapPin } from "lucide-react";
import { toast } from "sonner";
import { setMemoryFlags } from "@/actions/memories";
import type { MemoryVM } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import type { PhotoView } from "@/lib/types";
import { cn } from "@/lib/utils";

/** `date` and `where` are what the gallery shows for this photo: the memory's, or the photo's own when I chose it. */
export type ViewerItem = {
  photo: PhotoView;
  memory: MemoryVM;
  where: string | null;
  date?: string;
};

/** Storage serves a signed URL as an attachment when it carries `download`, so the browser saves instead of opening it. */
function downloadOf(url: string, filename: string) {
  return {
    url: `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(filename)}`,
    filename,
  };
}

const toolbarButton =
  "mx-1 my-2 inline-flex h-9 items-center gap-1.5 self-center rounded-full bg-white/15 px-3.5 text-sm font-medium text-white backdrop-blur hover:bg-white/25";

/**
 * Full-screen memory photos: previous / next (arrows, swipe, keyboard), zoom, caption, date and place,
 * a way to the memory, download of the original, and favourite. Esc closes it.
 */
export function MemoryPhotoViewer({
  items,
  index,
  onClose,
  onOpenMemory,
}: {
  items: ViewerItem[];
  index: number;
  onClose: () => void;
  onOpenMemory?: (id: string) => void;
}) {
  const t = useTranslations();
  const [current, setCurrent] = useState(index);
  const [favs, setFavs] = useState<Record<string, boolean>>({});
  const [, start] = useTransition();
  const item = items[current];
  const fav = item
    ? (favs[item.memory.id] ?? item.memory.favorite ?? false)
    : false;

  const toggleFav = () => {
    if (!item) return;
    const id = item.memory.id;
    start(async () => {
      setFavs((s) => ({ ...s, [id]: !fav }));
      const res = await setMemoryFlags(id, { favorite: !fav });
      if (!res.ok) {
        setFavs((s) => ({ ...s, [id]: fav }));
        toast.error(res.error);
      }
    });
  };

  const slides = useMemo(
    () =>
      items.map(({ photo, memory, where, date }, i) => {
        const when = fmtDate(date ?? memory.date, "EEE, d MMM yyyy");
        return {
          src: photo.url ?? photo.medium_url ?? photo.thumb_url ?? "",
          width: photo.width ?? undefined,
          height: photo.height ?? undefined,
          alt: photo.caption ?? memory.title ?? "",
          download: photo.url
            ? downloadOf(
                photo.url,
                `${(memory.title ?? "memory").replace(/[^\p{L}\p{N}]+/gu, "-")}-${i + 1}.webp`,
              )
            : undefined,
          title: photo.caption ?? memory.title ?? undefined,
          description: (
            <span className="flex flex-col gap-1 text-sm">
              {photo.caption && memory.title ? (
                <span className="text-white/90">{memory.title}</span>
              ) : null}
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-white/80">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="size-3.5" /> {when}
                </span>
                {where ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" /> {where}
                  </span>
                ) : null}
                <span className="num text-white/60">
                  {i + 1} / {items.length}
                </span>
              </span>
            </span>
          ),
        };
      }),
    [items],
  );

  return (
    <Lightbox
      open
      close={onClose}
      // The slides are built once: a new array makes the lightbox start again from `index`.
      index={current}
      on={{ view: ({ index: i }) => setCurrent(i) }}
      plugins={[Captions, Zoom, Download]}
      captions={{ descriptionTextAlign: "start", descriptionMaxLines: 4 }}
      carousel={{ finite: items.length <= 1 }}
      controller={{ closeOnBackdropClick: true }}
      render={
        items.length <= 1
          ? { buttonPrev: () => null, buttonNext: () => null }
          : undefined
      }
      styles={{ container: { backgroundColor: "rgb(10 12 16 / 0.96)" } }}
      toolbar={{
        buttons: [
          item ? (
            <button
              key="favorite"
              type="button"
              onClick={toggleFav}
              aria-pressed={fav}
              aria-label={fav ? t("memories.card.removeFavourite") : t("memories.card.addFavourite")}
              className={toolbarButton}
            >
              <Heart
                className={cn("size-4", fav && "fill-current text-[#ff6b6b]")}
              />
            </button>
          ) : null,
          onOpenMemory && item ? (
            <button
              key="open-memory"
              type="button"
              onClick={() => {
                onClose();
                onOpenMemory(item.memory.id);
              }}
              className={toolbarButton}
            >
              {t("memories.viewer.openMemory")} <ArrowUpRight className="size-4" />
            </button>
          ) : null,
          "download",
          "close",
        ].filter(Boolean) as React.ReactNode[],
      }}
      slides={slides}
    />
  );
}
