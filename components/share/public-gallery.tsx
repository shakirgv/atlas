"use client";
import { useTranslations } from "next-intl";
import "yet-another-react-lightbox/styles.css";
import { useCallback, useMemo, useState } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import type { PublicPhoto } from "@/lib/share";

/** Masonry with a lightbox. Only ever gets ids, sizes and captions, and the URLs come from the share route. */
export function PublicGallery({ photos, src }: { photos: PublicPhoto[]; src: (id: string, size: "thumb" | "full") => string }) {
  const t = useTranslations();
  const [index, setIndex] = useState(-1);
  // Built once per photo list: a new slides array makes the lightbox jump back to `index`.
  const slides = useMemo(() => photos.map((p) => ({ src: src(p.id, "full"), width: p.width ?? undefined, height: p.height ?? undefined, alt: p.caption ?? "" })), [photos, src]);
  if (!photos.length) return null;
  return (
    <>
      <div className="columns-2 gap-3 sm:columns-3 [&>*]:mb-3">
        {photos.map((p, i) => (
          <button key={p.id} type="button" onClick={() => setIndex(i)} className="block w-full overflow-hidden rounded-xl bg-surface-2" style={{ aspectRatio: p.width && p.height ? `${p.width}/${p.height}` : "4/3" }} aria-label={p.caption ?? t("common.openPhotoNumber", { number: i + 1 })}>
            <img src={src(p.id, "thumb")} alt={p.caption ?? ""} loading="lazy" className="size-full object-cover" />
          </button>
        ))}
      </div>
      <Lightbox
        open={index >= 0}
        close={() => setIndex(-1)}
        index={Math.max(0, index)}
        plugins={[Zoom]}
        styles={{ container: { backgroundColor: "rgb(10 12 16 / 0.96)" } }}
        slides={slides}
      />
    </>
  );
}

/** The gallery bound to a share's photo route. A client wrapper, since a function can't cross from the server. */
export function ShareGallery({ photos, base }: { photos: PublicPhoto[]; base: string }) {
  const src = useCallback((id: string, size: "thumb" | "full") => `${base}/photo/${id}?size=${size}`, [base]);
  return <PublicGallery photos={photos} src={src} />;
}
