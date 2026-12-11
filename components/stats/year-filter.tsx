"use client";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import type { YearFilter } from "@/lib/stats";
import { cn } from "@/lib/utils";

/** "All time" plus every year with trips, as a scrollable segmented control. */
export function YearFilterControl({ years, value, onChange }: { years: number[]; value: YearFilter; onChange: (y: YearFilter) => void }) {
  const t = useTranslations();
  const options: { value: YearFilter; label: string }[] = [{ value: "all", label: t("common.allTime") }, ...years.map((y) => ({ value: y, label: String(y) }))];
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div role="radiogroup" aria-label={t("common.year")} className="inline-flex rounded-[10px] border border-border bg-surface p-0.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn("num h-8 shrink-0 whitespace-nowrap rounded-[8px] px-3 text-[13px] font-medium text-muted transition-colors hover:text-ink max-md:h-10", value === o.value && "bg-ink text-bg hover:text-bg")}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The selected year, kept in the URL (?year=2027) so a view can be shared, bookmarked and carried between /stats pages. */
export function useYearParam(initial: YearFilter) {
  const [year, setYearState] = useState<YearFilter>(initial);
  const setYear = useCallback((y: YearFilter) => {
    setYearState(y);
    const url = new URL(window.location.href);
    if (y === "all") url.searchParams.delete("year");
    else url.searchParams.set("year", String(y));
    window.history.replaceState(window.history.state, "", url);
  }, []);
  return [year, setYear] as const;
}
