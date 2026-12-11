"use client";
import { Sparkles } from "lucide-react";
import { DISH_CATEGORY_META, DISH_STATUS_LABELS, type DishCategory, type DishStatus } from "@/lib/food";
import { uploadPhotosIndexed } from "@/lib/upload";
import { savePhotos } from "@/actions/photos";
import { cn } from "@/lib/utils";

/** My own photo of the dish, or its category's icon. Never a stock picture. */
export function DishThumb({ photo, category, name, className }: { photo: { thumbUrl: string | null; url: string | null } | null; category: DishCategory; name: string; className?: string }) {
  const Icon = DISH_CATEGORY_META[category].icon;
  const src = photo?.thumbUrl ?? photo?.url ?? null;
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-xl bg-accent-soft text-accent", className)}>
      {src ? (
        <img src={src} alt={name} className="size-full object-cover" loading="lazy" />
      ) : (
        <Icon className="size-1/2 max-h-8 max-w-8" aria-hidden />
      )}
    </span>
  );
}

export function DishStatusChip({ status }: { status: DishStatus }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium", status === "tried" ? "bg-visited-soft text-visited" : "bg-planned-soft text-ink")}>
      {DISH_STATUS_LABELS[status]}
    </span>
  );
}

/** "AI suggestion": a dish that came from Suggest dishes with AI. */
export function AiChip({ label = "AI suggestion" }: { label?: string }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 text-xs font-medium text-muted">
      <Sparkles className="size-3" aria-hidden /> {label}
    </span>
  );
}

/** Uploads photos of a dish after it was saved. Returns how many failed. */
export async function uploadDishPhotos(userId: string, dishId: string, files: File[]): Promise<{ failed: number; error: string | null }> {
  if (!files.length) return { failed: 0, error: null };
  const metas = await uploadPhotosIndexed(userId, "dish", dishId, files);
  const done = metas.filter((m): m is NonNullable<typeof m> => Boolean(m));
  if (!done.length) return { failed: files.length, error: null };
  const saved = await savePhotos("dish", dishId, done, { setCover: false });
  return { failed: files.length - done.length, error: saved.ok ? null : saved.error };
}
