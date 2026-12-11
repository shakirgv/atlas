"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { CalendarDays, Info, MapPin, Sparkles, X } from "lucide-react";
import { placeNameAt } from "@/actions/memories";
import { fmtDate } from "@/lib/dates";
import type { PhotoSuggestion } from "@/lib/memory-checks";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";

const names = new Map<string, Promise<string | null>>();
const key = (lat: number, lng: number) => `${lat.toFixed(2)},${lng.toFixed(2)}`;

/** "Mahé, Seychelles" for a point, looked up once per ~1 km and shared by every photo there. */
export function usePlaceName(point: { lat: number; lng: number } | null) {
  const k = point ? key(point.lat, point.lng) : "";
  const [name, setName] = useState<{ k: string; v: string | null }>({ k: "", v: null });
  useEffect(() => {
    if (!point) return;
    let alive = true;
    if (!names.has(k)) names.set(k, placeNameAt(point.lat, point.lng).then((r) => (r.ok ? r.data : null)).catch(() => null));
    void names.get(k)!.then((v) => alive && setName({ k, v }));
    return () => {
      alive = false;
    };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!point) return null;
  return name.k === k && name.v ? name.v : `${point.lat.toFixed(3)}, ${point.lng.toFixed(3)}`;
}

/**
 * A small note under a photo whose EXIF disagrees with its memory. Nothing changes unless a button is
 * clicked, and the photo is saved either way.
 */
export function PhotoSuggestionNote({
  suggestion,
  thumb,
  onUseDate,
  onUsePlace,
  onIgnore,
  usedDate,
  usedPlace,
}: {
  suggestion: PhotoSuggestion;
  thumb?: string | null;
  onUseDate?: () => void;
  onUsePlace?: () => void;
  onIgnore: () => void;
  usedDate?: boolean;
  usedPlace?: boolean;
}) {
  const t = useTranslations();
  const near = usePlaceName(suggestion.point);
  const parts = suggestion.date ? (near ? tr("memories.exif.takenNear", { date: fmtDate(suggestion.date, "d MMM yyyy"), place: near }) : tr("memories.exif.taken", { date: fmtDate(suggestion.date, "d MMM yyyy") })) : near ? tr("memories.exif.takenNearOnly", { place: near }) : tr("memories.exif.takenNoDate");
  const ask = suggestion.date && near ? tr("memories.exif.askBoth") : suggestion.date ? tr("memories.exif.askDate") : tr("memories.exif.askPlace");
  return (
    <div className="flex items-start gap-2 rounded-xl bg-surface-2 px-2.5 py-2 text-[13px] ring-1 ring-border" role="note">
      {thumb ? <img src={thumb} alt="" className="size-9 shrink-0 rounded-md object-cover" /> : <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />}
      <div className="min-w-0 flex-1">
        <p>
          {parts}. <span className="text-muted">{ask}</span>
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {suggestion.date && onUseDate && (
            <Button size="sm" variant={usedDate ? "soft" : "secondary"} className="h-7 px-2.5" onClick={onUseDate} aria-pressed={usedDate}>
              <CalendarDays /> {t("memories.exif.useDate")}
            </Button>
          )}
          {suggestion.point && onUsePlace && (
            <Button size="sm" variant={usedPlace ? "soft" : "secondary"} className="h-7 px-2.5" onClick={onUsePlace} aria-pressed={usedPlace}>
              <MapPin /> {t("memories.exif.usePlace")}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-7 px-2.5" onClick={onIgnore}>
            {t("memories.exif.ignore")}
          </Button>
        </div>
      </div>
      <button type="button" aria-label={t("common.dismiss")} onClick={onIgnore} className="text-muted hover:text-ink">
        <X className="size-4" />
      </button>
    </div>
  );
}

/** The tiny "photo date" mark in the gallery when the EXIF date differs from the memory's. */
export function PhotoDateMark({ exifDate, className }: { exifDate: string; className?: string }) {
  const t = useTranslations();
  return (
    <Tooltip content={t("memories.exif.photoDate", { date: fmtDate(exifDate, "d MMM yyyy") })}>
      <span className={className} aria-label={t("memories.exif.photoDate", { date: fmtDate(exifDate, "d MMM yyyy") })} role="img">
        <Info className="size-3" />
      </span>
    </Tooltip>
  );
}

const IGNORED = "atlas.exif-ignored";

/** Suggestions I dismissed stay dismissed in this browser. */
export function useIgnoredSuggestions() {
  const [ignored, setIgnored] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(window.localStorage.getItem(IGNORED) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const ignore = (id: string) =>
    setIgnored((s) => {
      const next = new Set(s).add(id);
      try {
        window.localStorage.setItem(IGNORED, JSON.stringify([...next].slice(-500)));
      } catch {
        /* private mode: dismissed for this visit only */
      }
      return next;
    });
  return { ignored, ignore };
}
