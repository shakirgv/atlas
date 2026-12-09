import { Route } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Travel day", or "Travel day · Moscow → St. Petersburg" when the route isn't shown beside it already. */
export function TravelDayBadge({ route, className }: { route?: string; className?: string }) {
  return (
    <span
      className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-ink", className)}
      title={route ? `Travel day: ${route}` : "Travel day: you move between two cities"}
      data-testid="travel-day-chip"
    >
      <Route className="size-3 shrink-0 text-planned" />
      <span className="shrink-0">Travel day</span>
      {route && <span className="truncate text-muted">· {route}</span>}
    </span>
  );
}
