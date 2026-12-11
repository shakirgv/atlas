"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Check, ChevronDown, Images } from "lucide-react";
import { tripPhotoOptions } from "@/actions/memories";
import type { TripPhotoOption } from "@/lib/memory-links";
import { cn } from "@/lib/utils";


type Library = { key: string; photos: TripPhotoOption[]; ready: boolean; error: string | null };

const EMPTY: Library = { key: "", photos: [], ready: false, error: null };

/** The photos a trip already has, fetched once per trip while the memory form is open. */
export function useTripPhotos(tripId: string, memoryId?: string): Library {
  const key = `${tripId}:${memoryId ?? ""}`;
  const [state, setState] = useState<Library>(EMPTY);
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    // Borrowing photos is optional: if this fails, the form still works without it.
    tripPhotoOptions(tripId, memoryId)
      .then((res) => {
        if (alive) setState(res.ok ? { key, photos: res.data, ready: true, error: null } : { key, photos: [], ready: false, error: res.error });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key, tripId, memoryId]);
  return state.key === key ? state : EMPTY;
}

export function TripPhotoPicker({ library, selected, onChange, disabled, defaultOpen }: { library: Library; selected: string[]; onChange: (ids: string[]) => void; disabled?: boolean; defaultOpen?: boolean }) {
  const t = useTranslations();
  const [toggled, setToggled] = useState<boolean | null>(null);
  if (library.error) return <p className="text-xs text-muted">{library.error}</p>;
  if (!library.photos.length) return null;
  const open = toggled ?? Boolean(defaultOpen);
  return (
    <div className="rounded-xl border border-border">
      <button type="button" onClick={() => setToggled(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm">
        <Images className="size-4 shrink-0 text-accent" />
        <span className="flex-1 font-medium">{t("memories.composer.tripPhotos")}</span>
        <span className="num text-xs text-muted">{selected.length ? t("common.selectedCount", { count: selected.length }) : tr("units.photos", { count: library.photos.length })}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto border-t border-border p-2 sm:grid-cols-5">
          {library.photos.map((p, i) => {
            const on = selected.includes(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  aria-label={p.caption ?? t("memories.composer.photoNumber", { number: i + 1 })}
                  onClick={() => onChange(on ? selected.filter((id) => id !== p.id) : [...selected, p.id])}
                  className={cn("relative block aspect-square w-full overflow-hidden rounded-lg bg-surface-2", on && "ring-2 ring-accent ring-offset-1 ring-offset-surface")}
                >
                  {p.thumbUrl && <img src={p.thumbUrl} alt="" loading="lazy" className="size-full object-cover" />}
                  {on && (
                    <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-accent text-white">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
