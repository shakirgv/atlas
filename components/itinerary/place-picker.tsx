"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronsUpDown, Loader2, MapPin, Search } from "lucide-react";
import { useGeocode, type GeoResult } from "@/hooks/use-geocode";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { mapPoiCategory } from "@/lib/poi";
import type { PlaceCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type PickerPlace = { id: string; name: string; category: string; city_id: string; lat: number | null; lng: number | null; address?: string | null; visit_minutes?: number | null };
export type PickedPoi = { name: string; lat: number; lng: number; category: PlaceCategory; address: string | null; opening_hours: string | null; phone: string | null; url: string | null };
export type Pick = { kind: "place"; place: PickerPlace } | { kind: "poi"; poi: PickedPoi } | { kind: "none" };

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function poiFromResult(r: GeoResult): PickedPoi {
  return { name: r.name, lat: r.lat, lng: r.lng, category: mapPoiCategory(r.categories ?? []) ?? "sight", address: r.address, opening_hours: r.hours ?? null, phone: r.phone ?? null, url: r.url ?? null };
}

/**
 * The place a stop is at: one of the day's city's places, found by typing, or a point of interest found on the
 * map, which becomes a new place. The list is as wide as the form, so long names are read whole.
 */
export function PlacePicker({
  places,
  value,
  near,
  cityName,
  onPick,
  allowNone = true,
  trigger,
  open: openProp,
  onOpenChange,
  align = "start",
}: {
  places: PickerPlace[];
  value?: string | null;
  near: { lat: number; lng: number } | null;
  cityName?: string | null;
  onPick: (pick: Pick) => void;
  allowNone?: boolean;
  /** A custom button; by default a full-width field showing the chosen place. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end" | "center";
}) {
  const t = useTranslations();
  const [own, setOwn] = useState(false);
  const open = openProp ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const [query, setQuery] = useState("");
  const current = places.find((p) => p.id === value);
  const { results, loading } = useGeocode(query, { poi: true, near, enabled: open && query.trim().length >= 3 });
  const local = useMemo(() => {
    const q = fold(query.trim());
    return (q ? places.filter((p) => fold(p.name).includes(q)) : places).slice(0, 40);
  }, [places, query]);
  // A result that is already one of my places is shown once, as mine.
  const known = new Set(places.map((p) => fold(p.name)));
  const remote = results.filter((r) => !known.has(fold(r.name))).slice(0, 8);

  const choose = (pick: Pick) => {
    setOpen(false);
    setQuery("");
    onPick(pick);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            aria-label={t("itinerary.stop.linkedPlace")}
            className="flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-start text-sm transition-colors hover:border-ink/30"
          >
            <MapPin className="size-4 shrink-0 text-accent" />
            <span className={cn("min-w-0 flex-1 truncate", !current && "text-muted")}>{current ? current.name : t("itinerary.placePicker.noPlaceSearch")}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[var(--radix-popover-trigger-width)] min-w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-hidden p-0" onClick={(e) => e.stopPropagation()}>
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder={cityName ? t("itinerary.placePicker.searchIn", { city: cityName }) : t("itinerary.placePicker.search")} aria-label={t("itinerary.unscheduled.search")} />
          <CommandList>
            <CommandEmpty>{loading ? t("itinerary.placePicker.searching") : query.trim().length < 3 ? t("itinerary.placePicker.typeToSearch") : t("itinerary.placePicker.noMatch")}</CommandEmpty>
            {allowNone && !query && (
              <CommandGroup>
                <CommandItem value="__none" onSelect={() => choose({ kind: "none" })}>
                  <span className="text-muted">{t("itinerary.stop.noPlace")}</span>
                  <Check className={cn("ms-auto", !value ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              </CommandGroup>
            )}
            {local.length > 0 && (
              <CommandGroup heading={cityName ? t("itinerary.placePicker.myPlacesIn", { city: cityName }) : t("itinerary.placePicker.myPlaces")}>
                {local.map((p) => {
                  const meta = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
                  return (
                    <CommandItem key={p.id} value={`place:${p.id}`} onSelect={() => choose({ kind: "place", place: p })}>
                      <meta.icon className="size-4 shrink-0" style={{ color: meta.color }} />
                      <span className="min-w-0 flex-1 whitespace-normal wrap-break-word">{p.name}</span>
                      {p.lat == null && <span className="shrink-0 text-xs text-muted">{t("itinerary.placePicker.noPin")}</span>}
                      <Check className={cn("shrink-0", p.id === value ? "opacity-100" : "opacity-0")} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
            {(remote.length > 0 || (loading && query.trim().length >= 3)) && (
              <CommandGroup heading={t("itinerary.placePicker.onTheMap")}>
                {loading && !remote.length && (
                  <p className="flex items-center gap-2 px-2.5 py-2 text-sm text-muted">
                    <Loader2 className="size-4 animate-spin" /> {t("itinerary.placePicker.searching")}
                  </p>
                )}
                {remote.map((r) => (
                  <CommandItem key={r.id} value={`poi:${r.id}`} onSelect={() => choose({ kind: "poi", poi: poiFromResult(r) })}>
                    <Search className="size-4 shrink-0 text-muted" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="whitespace-normal wrap-break-word">{r.name}</span>
                      {r.address && <span className="truncate text-xs text-muted">{r.address}</span>}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
