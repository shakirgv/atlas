"use client";
import { tr } from "@/lib/i18n";
import { setStoredValue, useStoredValue } from "@/lib/language/use-device";
import { cn } from "@/lib/utils";

export type ViewScope = "trip" | "all";

const SCOPES = [
  { value: "trip", get label() { return tr("common.thisTrip"); } },
  { value: "all", get label() { return tr("common.allTime"); } },
] as const;

/**
 * "This trip" or "All time", remembered on this device under `storageKey`.
 * Without a trip in focus there is no single trip to show, so it reads "All time" and "This trip" is disabled.
 */
export function useViewScope(storageKey: string, hasTrip: boolean): ViewScope {
  const stored = useStoredValue(storageKey);
  return hasTrip && stored !== "all" ? "trip" : "all";
}

export function ScopeToggle({ storageKey, value, hasTrip, className, label = "Numbers shown", allLabel }: { storageKey: string; value: ViewScope; hasTrip: boolean; className?: string; label?: string; allLabel?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex w-fit rounded-full border border-border bg-surface p-0.5 text-xs font-medium", className)}>
      {SCOPES.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.value === "trip" && !hasTrip}
          onClick={() => setStoredValue(storageKey, o.value)}
          className={cn("h-7 rounded-full px-3 transition-colors disabled:opacity-40", value === o.value ? "bg-accent-soft text-accent" : "text-muted hover:text-ink")}
        >
          {o.value === "all" && allLabel ? allLabel : o.label}
        </button>
      ))}
    </div>
  );
}
