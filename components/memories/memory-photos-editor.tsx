"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { setPhotoDisplay } from "@/actions/memories";
import { deletePhoto, updatePhotoCaption } from "@/actions/photos";
import { photoSuggestion } from "@/lib/memory-checks";
import type { PhotoView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/confirm";
import { Tooltip } from "@/components/ui/tooltip";
import { PhotoSuggestionNote, useIgnoredSuggestions } from "./photo-suggestion";

/**
 * A memory's saved photos in the form: a caption under each (saved when the field loses focus), a star to
 * make one the cover, delete for its own uploads, and the EXIF note when a photo's date or place differs.
 */
export function MemoryPhotosEditor({
  photos,
  coverId,
  onCover,
  date,
  city,
  disabled,
}: {
  photos: PhotoView[];
  coverId: string;
  onCover: (id: string) => void;
  date: string;
  city: { lat: number | null; lng: number | null } | null;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [, start] = useTransition();
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [used, setUsed] = useState<Record<string, { date?: boolean; place?: boolean }>>({});
  const { ignored, ignore } = useIgnoredSuggestions();
  const cover = coverId || photos[0]?.id;

  const saveCaption = (p: PhotoView) => {
    const value = captions[p.id];
    if (value === undefined || value === (p.caption ?? "")) return;
    start(async () => {
      const res = await updatePhotoCaption(p.id, value.trim());
      if (!res.ok) toast.error(res.error);
    });
  };
  const display = (p: PhotoView, flag: "date" | "place") =>
    start(async () => {
      const on = !(used[p.id]?.[flag] ?? (flag === "date" ? p.use_own_date : p.use_own_place));
      const res = await setPhotoDisplay(p.id, flag === "date" ? { use_own_date: on } : { use_own_place: on });
      if (!res.ok) return void toast.error(res.error);
      setUsed((s) => ({ ...s, [p.id]: { ...s[p.id], [flag]: on } }));
    });

  const notes = photos.flatMap((p) => {
    if (ignored.has(p.id)) return [];
    const s = photoSuggestion(p, { date }, city);
    return s ? [{ p, s }] : [];
  });

  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p) => {
          const isCover = p.id === cover;
          return (
            <li key={p.id} className="flex flex-col gap-1">
              <div className="group relative aspect-square overflow-hidden rounded-lg bg-surface-2">
                {p.thumb_url && <img src={p.thumb_url} alt={p.caption ?? ""} className="size-full object-cover" loading="lazy" />}
                <Tooltip content={isCover ? t("memories.exif.coverPhoto") : t("memories.exif.setCover")}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onCover(isCover ? "" : p.id)}
                    aria-pressed={isCover}
                    aria-label={isCover ? t("memories.exif.coverPhoto") : t("memories.exif.setCover")}
                    className={cn("absolute left-1 top-1 grid size-7 place-items-center rounded-full backdrop-blur", isCover ? "bg-accent text-white" : "bg-black/45 text-white opacity-80 hover:opacity-100")}
                  >
                    <Star className={cn("size-3.5", isCover && "fill-current")} />
                  </button>
                </Tooltip>
                {p.entity_type === "memory" && (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={t("memories.exif.deletePhoto")}
                    onClick={async () => {
                      if (!(await confirm({ title: t("memories.exif.deletePhotoTitle"), confirmLabel: t("memories.drafts.deleteConfirm") }))) return;
                      start(async () => {
                        const res = await deletePhoto(p.id);
                        if (!res.ok) toast.error(res.error);
                      });
                    }}
                    className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-80"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
              <input
                value={captions[p.id] ?? p.caption ?? ""}
                onChange={(e) => setCaptions((c) => ({ ...c, [p.id]: e.target.value }))}
                onBlur={() => saveCaption(p)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLInputElement).blur())}
                maxLength={500}
                placeholder={t("memories.exif.caption")}
                aria-label={t("memories.exif.photoCaption")}
                className="h-7 w-full rounded-md bg-transparent px-1 text-xs outline-none placeholder:text-muted/70 focus:bg-surface-2"
              />
            </li>
          );
        })}
      </ul>
      {notes.map(({ p, s }) => (
        <PhotoSuggestionNote
          key={p.id}
          suggestion={s}
          thumb={p.thumb_url}
          usedDate={used[p.id]?.date ?? p.use_own_date ?? false}
          usedPlace={used[p.id]?.place ?? p.use_own_place ?? false}
          onUseDate={() => display(p, "date")}
          onUsePlace={() => display(p, "place")}
          onIgnore={() => ignore(p.id)}
        />
      ))}
    </div>
  );
}
