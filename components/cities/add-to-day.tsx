"use client";
import { CalendarPlus } from "lucide-react";
import { fmtDate } from "@/lib/dates";
import type { DayOption } from "@/lib/city-page";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** "Add to day" menu: the way to schedule a place on a phone or with the keyboard, where dragging is not available. */
export function AddToDayMenu({ days, onPick, className, disabled }: { days: DayOption[]; onPick: (dayId: string) => void; className?: string; disabled?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Add to day"
          title="Add to day"
          disabled={disabled}
          className={cn("grid size-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50 max-md:size-11", className)}
        >
          <CalendarPlus className="size-[18px]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
        <DropdownMenuLabel>Add to day</DropdownMenuLabel>
        {days.length ? (
          days.map((d) => (
            <DropdownMenuItem key={d.id} onSelect={() => onPick(d.id)}>
              <span className="font-medium">{d.label}</span>
              {d.date && <span className="text-muted">{fmtDate(d.date, "EEE d MMM")}</span>}
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-2 py-1.5 text-sm text-muted">No itinerary days yet. Create them in the planner.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
