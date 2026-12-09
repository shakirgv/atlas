"use client";
import { useState, useTransition } from "react";
import { CalendarPlus, CircleCheck, Heart, HeartOff, Loader2, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { deletePlaces, restorePlaceCategories, restorePlaceMustSee, restorePlaceStatuses, schedulePlace, setPlacesCategory, setPlacesMustSee, setPlacesStatus, unschedulePlace } from "@/actions/places";
import type { PlaceVM } from "@/lib/data";
import { dayFitsPlace, splitForDay } from "@/lib/place-list";
import { PLACE_CATEGORIES, type PlaceCategory, type PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_STATUS_META } from "@/lib/status";
import { fmtDate } from "@/lib/dates";
import { pluralize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NativeSelect } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type BulkDay = { id: string; trip_country_id: string; city_id: string | null; day_number: number; date: string | null };
type CityRef = { id: string; name: string; trip_country_id: string };

const undoable = (message: string, undo: () => Promise<{ ok: boolean; error?: string }>) =>
  toast.success(message, {
    action: {
      label: "Undo",
      onClick: () => void undo().then((r) => (r.ok ? toast.success("Undone") : toast.error(r.error ?? "Failed"))),
    },
  });

/** The sticky bar at the bottom while places are selected: Add to day, Set status, Must-see, Set category, Delete. */
export function BulkBar({ selected, days, cities, onClear }: { selected: PlaceVM[]; days: BulkDay[]; cities: CityRef[]; onClear: () => void }) {
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const [dayId, setDayId] = useState("");
  const [dayOpen, setDayOpen] = useState(false);
  const count = selected.length;
  const cityName = (id: string | null) => cities.find((c) => c.id === id)?.name ?? "";
  // Days of the cities the selection is in, so the picker never offers a day nobody can use.
  const choices = days.filter((d) => selected.some((p) => dayFitsPlace(d, p, cities))).sort((a, b) => (a.city_id ?? "").localeCompare(b.city_id ?? "") || a.day_number - b.day_number);
  const chosen = days.find((d) => d.id === dayId) ?? null;
  const split = chosen ? splitForDay(selected, chosen, cities) : null;

  const run = (fn: () => Promise<void>) => start(fn);

  const addToDay = () =>
    run(async () => {
      if (!chosen || !split?.fit.length) return;
      const made: { stopId: string; placeId: string }[] = [];
      for (const p of split.fit) {
        const res = await schedulePlace(p.id, chosen.id, null);
        if (res.ok) made.push({ stopId: res.data.id, placeId: p.id });
        else toast.error(`${p.name}: ${res.error}`);
      }
      setDayOpen(false);
      if (!made.length) return;
      const skipped = split.skipped.length;
      undoable(`${pluralize(made.length, "place")} added to Day ${chosen.day_number}${skipped ? `. ${skipped} from other cities skipped.` : ""}`, async () => {
        for (const m of made) await unschedulePlace(m.stopId, m.placeId);
        return { ok: true };
      });
    });

  const setStatus = (status: PlaceStatus) =>
    run(async () => {
      const res = await setPlacesStatus(selected.map((p) => p.id), status);
      if (!res.ok) return void toast.error(res.error);
      undoable(`${pluralize(count, "place")} set to ${PLACE_STATUS_META[status].label}`, () => restorePlaceStatuses(res.data.previous));
    });

  const setMustSee = (value: boolean) =>
    run(async () => {
      const res = await setPlacesMustSee(selected.map((p) => p.id), value);
      if (!res.ok) return void toast.error(res.error);
      undoable(value ? `${pluralize(count, "place")} marked as must-see` : `${pluralize(count, "place")} unmarked`, () => restorePlaceMustSee(res.data.previous));
    });

  const setCategory = (category: PlaceCategory) =>
    run(async () => {
      const res = await setPlacesCategory(selected.map((p) => p.id), category);
      if (!res.ok) return void toast.error(res.error);
      undoable(`${pluralize(count, "place")} set to ${PLACE_CATEGORY_META[category].label}`, () => restorePlaceCategories(res.data.previous));
    });

  const remove = async () => {
    const yes = await confirm({ title: `Delete ${pluralize(count, "place")}?`, description: "They are removed from your itinerary days too, and their photos are deleted. This can't be undone.", confirmLabel: "Delete", destructive: true });
    if (!yes) return;
    run(async () => {
      const res = await deletePlaces(selected.map((p) => p.id));
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${pluralize(res.data.deleted, "place")} deleted`);
      onClear();
    });
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] backdrop-blur md:left-[72px]" role="toolbar" aria-label="Actions for selected places" data-testid="bulk-bar">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
        <span className="num mr-1 text-sm font-medium" aria-live="polite">
          {count} selected
        </span>
        {pending && <Loader2 className="size-4 animate-spin text-muted" />}

        <Popover open={dayOpen} onOpenChange={setDayOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <CalendarPlus /> Add to day…
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-3">
            {choices.length ? (
              <div className="flex flex-col gap-2.5">
                <label className="flex flex-col gap-1 text-[13px] font-medium">
                  Day
                  <NativeSelect value={dayId} onChange={(e) => setDayId(e.target.value)} aria-label="Day">
                    <option value="">Choose a day</option>
                    {choices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {cityName(d.city_id) ? `${cityName(d.city_id)} · ` : ""}Day {d.day_number}
                        {d.date ? ` · ${fmtDate(d.date, "EEE d MMM")}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                {split && split.skipped.length > 0 && (
                  <p className="text-xs text-muted" data-testid="bulk-skipped">
                    {pluralize(split.skipped.length, "place")} {split.skipped.length === 1 ? "is" : "are"} in another city and will be skipped.
                  </p>
                )}
                <Button size="sm" onClick={addToDay} disabled={!split?.fit.length || pending}>
                  Add {split ? pluralize(split.fit.length, "place") : "places"}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted">The cities of these places have no itinerary days yet. Create them in the planner.</p>
            )}
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <CircleCheck /> Set status
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Set status</DropdownMenuLabel>
            {(["want", "visited"] as const).map((s) => (
              <DropdownMenuItem key={s} onSelect={() => setStatus(s)}>
                {PLACE_STATUS_META[s].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button size="sm" variant="secondary" disabled={!count || pending} onClick={() => setMustSee(true)}>
          <Heart /> Must-see
        </Button>
        <Button size="sm" variant="secondary" disabled={!count || pending} onClick={() => setMustSee(false)}>
          <HeartOff /> Not must-see
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <Tag /> Set category
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
            <DropdownMenuLabel>Set category</DropdownMenuLabel>
            {PLACE_CATEGORIES.map((c) => {
              const m = PLACE_CATEGORY_META[c];
              return (
                <DropdownMenuItem key={c} onSelect={() => setCategory(c)}>
                  <m.icon className="size-4" style={{ color: m.color }} /> {m.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button size="sm" variant="secondary" disabled={!count || pending} onClick={remove} className="text-danger">
          <Trash2 /> Delete
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear} className="ml-auto">
          <X /> Done
        </Button>
      </div>
    </div>
  );
}


