import { Route } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Travel day · Moscow → St. Petersburg": a day that two consecutive cities share. */
export function TravelDayBadge({ route, className }: { route: string; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-ink", className)} title={`Travel day: ${route}`} data-testid="travel-day-chip">
      <Route className="size-3 shrink-0 text-planned" />
      <span className="shrink-0">Travel day</span>
      <span className="truncate text-muted">· {route}</span>
    </span>
  );
}
