"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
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
      label: tr("common.undo"),
      onClick: () => void undo().then((r) => (r.ok ? toast.success(tr("places.undone")) : toast.error(r.error ?? tr("common.failed")))),
    },
  });

/** The sticky bar at the bottom while places are selected: Add to day, Set status, Must-see, Set category, Delete. */
export function BulkBar({ selected, days, cities, onClear }: { selected: PlaceVM[]; days: BulkDay[]; cities: CityRef[]; onClear: () => void }) {
  const t = useTranslations();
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
      undoable(`${tr("units.places", { count: made.length })} added to Day ${chosen.day_number}${skipped ? `. ${skipped} from other cities skipped.` : ""}`, async () => {
        for (const m of made) await unschedulePlace(m.stopId, m.placeId);
        return { ok: true };
      });
    });

  const setStatus = (status: PlaceStatus) =>
    run(async () => {
      const res = await setPlacesStatus(selected.map((p) => p.id), status);
      if (!res.ok) return void toast.error(res.error);
      undoable(`${tr("units.places", { count: count })} set to ${PLACE_STATUS_META[status].label}`, () => restorePlaceStatuses(res.data.previous));
    });

  const setMustSee = (value: boolean) =>
    run(async () => {
      const res = await setPlacesMustSee(selected.map((p) => p.id), value);
      if (!res.ok) return void toast.error(res.error);
      undoable(value ? `${tr("units.places", { count: count })} marked as must-see` : `${tr("units.places", { count: count })} unmarked`, () => restorePlaceMustSee(res.data.previous));
    });

  const setCategory = (category: PlaceCategory) =>
    run(async () => {
      const res = await setPlacesCategory(selected.map((p) => p.id), category);
      if (!res.ok) return void toast.error(res.error);
      undoable(`${tr("units.places", { count: count })} set to ${PLACE_CATEGORY_META[category].label}`, () => restorePlaceCategories(res.data.previous));
    });

  const remove = async () => {
    const yes = await confirm({ title: t("cities.detail.deleteTitle", { city: tr("units.places", { count: count }) }), description: t("places.bulk.deleteBody"), confirmLabel: t("places.bulk.delete"), destructive: true });
    if (!yes) return;
    run(async () => {
      const res = await deletePlaces(selected.map((p) => p.id));
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("cities.detail.deleted", { city: tr("units.places", { count: res.data.deleted }) }));
      onClear();
    });
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] backdrop-blur md:left-[72px]" role="toolbar" aria-label={t("places.bulk.toolbar")} data-testid="bulk-bar">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
        <span className="num mr-1 text-sm font-medium" aria-live="polite">
          {t("places.bulk.selected", { count })}
        </span>
        {pending && <Loader2 className="size-4 animate-spin text-muted" />}

        <Popover open={dayOpen} onOpenChange={setDayOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <CalendarPlus /> {t("places.bulk.addToDay")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-3">
            {choices.length ? (
              <div className="flex flex-col gap-2.5">
                <label className="flex flex-col gap-1 text-[13px] font-medium">
                  {t("places.bulk.day")}
                  <NativeSelect value={dayId} onChange={(e) => setDayId(e.target.value)} aria-label={t("places.bulk.day")}>
                    <option value="">{t("places.bulk.chooseDay")}</option>
                    {choices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {cityName(d.city_id) ? `${cityName(d.city_id)} · ` : ""}{t("places.drawer.dayLabel", { number: d.day_number })}
                        {d.date ? ` · ${fmtDate(d.date, "EEE d MMM")}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                {split && split.skipped.length > 0 && (
                  <p className="text-xs text-muted" data-testid="bulk-skipped">
                    {tr("units.places", { count: split.skipped.length })} {split.skipped.length === 1 ? "is" : "are"} in another city and will be skipped.
                  </p>
                )}
                <Button size="sm" onClick={addToDay} disabled={!split?.fit.length || pending}>
                  {t("common.add")} {split ? tr("units.places", { count: split.fit.length }) : "places"}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted">{t("places.bulk.noDays")}</p>
            )}
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <CircleCheck /> {t("places.bulk.setStatus")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>{t("places.bulk.setStatus")}</DropdownMenuLabel>
            {(["want", "visited"] as const).map((s) => (
              <DropdownMenuItem key={s} onSelect={() => setStatus(s)}>
                {PLACE_STATUS_META[s].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button size="sm" variant="secondary" disabled={!count || pending} onClick={() => setMustSee(true)}>
          <Heart /> {t("places.dialog.mustSee")}
        </Button>
        <Button size="sm" variant="secondary" disabled={!count || pending} onClick={() => setMustSee(false)}>
          <HeartOff /> {t("places.bulk.notMustSee")}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" disabled={!count || pending}>
              <Tag /> {t("places.bulk.setCategory")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
            <DropdownMenuLabel>{t("places.bulk.setCategory")}</DropdownMenuLabel>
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
          <Trash2 /> {t("places.bulk.delete")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear} className="ml-auto">
          <X /> {t("places.bulk.done")}
        </Button>
      </div>
    </div>
  );
}


