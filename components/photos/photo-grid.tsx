"use client";
import { useTranslations } from "next-intl";
import { fmtDateTime } from "@/lib/format";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Lightbox from "yet-another-react-lightbox";
import Captions from "yet-another-react-lightbox/plugins/captions";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import { ImagePlus, Loader2, MoreHorizontal, Pencil, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deletePhoto, savePhotos, setPhotoAsCover, updatePhotoCaption } from "@/actions/photos";
import { IMAGE_ACCEPT, uploadPhotos, type UploadProgress } from "@/lib/upload";
import type { PhotoEntityType, PhotoView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/confirm";
import { useWorkspace } from "@/components/shell/workspace";

/** Shared lightbox: shows captions and the Wikimedia attribution when present. */
export function PhotoLightbox({ photos, index, onClose }: { photos: PhotoView[]; index: number; onClose: () => void }) {
  // Built once per photo list: a new slides array makes the lightbox jump back to `index`.
  const slides = useMemo(
    () =>
      photos.map((p) => ({
        src: p.url ?? p.thumb_url ?? "",
        width: p.width ?? undefined,
        height: p.height ?? undefined,
        title: p.caption ?? undefined,
        description: [p.taken_at ? fmtDateTime(p.taken_at) : null, p.attribution].filter(Boolean).join(" · ") || undefined,
      })),
    [photos],
  );
  return (
    <Lightbox
      open={index >= 0}
      close={onClose}
      index={Math.max(0, index)}
      plugins={[Captions, Zoom]}
      captions={{ descriptionTextAlign: "start", descriptionMaxLines: 4 }}
      styles={{ container: { backgroundColor: "rgb(10 12 16 / 0.96)" } }}
      slides={slides}
    />
  );
}

/** Thumbnail grid with lightbox, upload, caption edit, set-as-cover and delete. */
export function PhotoGrid({
  photos,
  entityType,
  entityId,
  canUpload = true,
  columns = "grid-cols-3",
  setCoverOnUpload = false,
  addVariant = "tile",
}: {
  photos: PhotoView[];
  entityType: PhotoEntityType;
  entityId: string;
  canUpload?: boolean;
  columns?: string;
  setCoverOnUpload?: boolean;
  addVariant?: "tile" | "pill";
}) {
  const t = useTranslations();
  const ws = useWorkspace();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(-1);
  const [progress, setProgress] = useState<Record<number, UploadProgress>>({});
  const [uploading, setUploading] = useState(0);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [, start] = useTransition();
  const confirm = useConfirm();

  const upload = async (files: File[]) => {
    setUploading(files.length);
    const metas = await uploadPhotos(ws.userId, entityType, entityId, files, (i, p) => setProgress((s) => ({ ...s, [i]: p })));
    if (metas.length) {
      const res = await savePhotos(entityType, entityId, metas, { setCover: setCoverOnUpload });
      if (!res.ok) toast.error(res.error);
      else toast.success(`${metas.length} photo${metas.length > 1 ? "s" : ""} added`);
    }
    if (metas.length < files.length) toast.error(t("photos.photoGrid.uploadSFailed", { metasCount: files.length - metas.length }));
    setUploading(0);
    setProgress({});
    router.refresh();
  };

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.failed"));
      toast.success(msg);
      router.refresh();
    });

  const done = Object.values(progress).filter((p) => p.status === "done" || p.status === "error").length;

  return (
    <div>
      <div className={cn("grid gap-2", columns)}>
        {photos.map((p, i) => (
          <div key={p.id} className="group relative aspect-square overflow-hidden rounded-xl bg-surface-2 ring-1 ring-border">
            <button type="button" onClick={() => setIndex(i)} className="block size-full" aria-label={t("common.openPhotoNumber", { number: i + 1 })}>
              {p.thumb_url ? <img src={p.thumb_url} alt={p.caption ?? ""} className="size-full object-cover transition-transform duration-300 group-hover:scale-105" loading="lazy" /> : null}
            </button>
            {editing?.id === p.id ? (
              <form
                className="absolute inset-x-1.5 bottom-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = editing.value;
                  setEditing(null);
                  act(() => updatePhotoCaption(p.id, v), "Caption saved");
                }}
              >
                <input
                  autoFocus
                  value={editing.value}
                  onChange={(e) => setEditing({ id: p.id, value: e.target.value })}
                  onBlur={() => setEditing(null)}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                  placeholder={t("photos.captionPlaceholder")}
                  aria-label={t("photos.caption")}
                  className="h-8 w-full rounded-lg bg-white/95 px-2 text-xs text-ink outline-none"
                />
              </form>
            ) : p.caption && <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-[11px] text-white">{p.caption}</span>}
            <DropdownMenu>
              <DropdownMenuTrigger className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-black/45 text-white opacity-100 backdrop-blur transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" aria-label={t("photos.options")}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setTimeout(() => setEditing({ id: p.id, value: p.caption ?? "" }), 50)}>
                  <Pencil /> {t("photos.editCaption")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => act(() => setPhotoAsCover(p.id), "Cover updated")}>
                  <Star /> {t("photos.setCover")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onSelect={async () => {
                    if (await confirm({ title: t("photos.deleteTitle"), confirmLabel: t("photos.delete") })) act(() => deletePhoto(p.id), "Photo deleted");
                  }}
                >
                  <Trash2 /> {t("photos.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
        {canUpload && addVariant === "tile" && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={uploading > 0}
            className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-2 text-xs font-medium text-muted transition-colors hover:border-accent/50 hover:text-ink"
          >
            {uploading ? (
              <>
                <Loader2 className="size-5 animate-spin text-accent" />
                {done}/{uploading}
              </>
            ) : (
              <>
                <ImagePlus className="size-5 text-accent" />
                {t("common.addPhotos")}
              </>
            )}
          </button>
        )}
      </div>
      {canUpload && addVariant === "pill" && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={uploading > 0}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-xs font-medium text-muted transition-colors hover:border-accent/50 hover:text-ink"
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin text-accent" /> : <ImagePlus className="size-3.5 text-accent" />}
          {uploading ? t("photos.uploadingProgress", { done, total: uploading }) : t("common.addPhotos")}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) void upload(files);
          e.target.value = "";
        }}
      />
      <PhotoLightbox photos={photos} index={index} onClose={() => setIndex(-1)} />
    </div>
  );
}
