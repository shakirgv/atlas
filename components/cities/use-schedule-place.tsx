"use client";
import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import { schedulePlace, unschedulePlace } from "@/actions/places";
import { defaultSlot, type DayOption } from "@/lib/city-page";
import type { ItineraryItem, PlaceStatus } from "@/lib/types";

/**
 * Puts a place on a day with the default time slot (after the day's last stop, rounded to 30 minutes), and
 * offers Undo in the toast. Shared by drag and drop, the "Add to day" menu and the map's popup.
 */
export function useSchedulePlace(items: Pick<ItineraryItem, "day_id" | "start_time" | "end_time">[], days: DayOption[]) {
  const [pending, start] = useTransition();
  const schedule = useCallback(
    (place: { id: string; name: string; status: string }, dayId: string) => {
      const day = days.find((d) => d.id === dayId);
      if (!day) return void toast.error("Create that day in the itinerary first.");
      const time = defaultSlot(items.filter((i) => i.day_id === dayId));
      start(async () => {
        const res = await schedulePlace(place.id, dayId, time);
        if (!res.ok) return void toast.error(res.error);
        toast.success(`${place.name} added to ${day.label}, ${time}`, {
          action: {
            label: "Undo",
            onClick: () => {
              void unschedulePlace(res.data.id, place.id, place.status as PlaceStatus).then((r) => (r.ok ? toast.success("Undone") : toast.error(r.error)));
            },
          },
        });
      });
    },
    [items, days],
  );
  return { schedule, pending };
}
