"use client";
import { useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** 1–5 stars to pick; picking the current value again clears it. */
export function StarRatingInput({ value, onChange, label, disabled }: { value: number | null; onChange: (v: number | null) => void; label?: string; disabled?: boolean }) {
  const t = useTranslations("common");
  return (
    <div className="flex gap-1" role="radiogroup" aria-label={label ?? t("rating")}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={t("starsLabel", { count: n })}
          disabled={disabled}
          onClick={() => onChange(value === n ? null : n)}
          className="grid size-9 place-items-center rounded-lg hover:bg-ink/5 disabled:opacity-50"
        >
          <Star className={cn("size-5", (value ?? 0) >= n ? "fill-planned text-planned" : "text-border")} />
        </button>
      ))}
    </div>
  );
}

/** Read-only stars, for cards. */
export function StarRating({ value, className }: { value: number; className?: string }) {
  const t = useTranslations("common");
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={t("ratedStars", { count: value })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("size-3.5", value >= n ? "fill-planned text-planned" : "text-border")} aria-hidden />
      ))}
    </span>
  );
}
