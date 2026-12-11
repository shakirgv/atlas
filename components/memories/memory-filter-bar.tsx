"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Heart, Search, X } from "lucide-react";
import { clearFilters, hasFilters, moodList, withCity, withCountry, type FilterOption, type MemoryFilters } from "@/lib/memory-filters";
import { MEMORY_TYPE_HINT, MEMORY_TYPE_LABEL, MEMORY_TYPES, MOODS, moodLabel } from "@/lib/memory-checks";
import { cn } from "@/lib/utils";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { FilterChip } from "@/components/ui/misc";
import { Tooltip } from "@/components/ui/tooltip";
import { Emoji } from "@/components/common/emoji";

type Options = { countries: FilterOption[]; cities: (FilterOption & { country: string })[]; years: FilterOption[]; tags: FilterOption[] };
const ALL = "__all";

/** A Combobox whose first choice is "All …"; the empty value means all. */
function FilterPick({ value, onChange, options, all, label, className, disabled }: { value: string; onChange: (v: string) => void; options: FilterOption[]; all: string; label: string; className?: string; disabled?: boolean }) {
  const t = useTranslations();
  // A value from the URL that matches nothing still shows, so it can be cleared.
  const list = value && !options.some((o) => o.value === value) ? [...options, { value, label: value, count: 0 }] : options;
  return (
    <Combobox
      value={value || ALL}
      onChange={(v) => onChange(v === ALL ? "" : v)}
      options={[{ value: ALL, label: all }, ...list.map((o) => ({ value: o.value, label: o.label }))]}
      placeholder={all}
      searchPlaceholder={t("memories.filter.searchNamed", { field: label.toLowerCase() })}
      emptyText={t("memories.filter.nothingFound")}
      aria-label={label}
      className={className}
      disabled={disabled}
    />
  );
}

/** Search and filters shared by Timeline, Gallery and Map. Every filter is kept in the URL. */
export function MemoryFilterBar({
  filters,
  onChange,
  options,
  trips,
  defaultTrip,
  moods,
  shown,
  total,
}: {
  filters: MemoryFilters;
  onChange: (f: MemoryFilters) => void;
  options: Options;
  trips: { id: string; title: string }[];
  defaultTrip: string;
  /** Moods used by at least one memory; only these get a chip. */
  moods: string[];
  shown: number;
  total: number;
}) {
  const tx = useTranslations();
  const cities = options.cities.filter((c) => !filters.country || c.country === filters.country);
  const active = hasFilters(filters, defaultTrip);
  const picked = moodList(filters.mood);
  const toggleMood = (m: string) => onChange({ ...filters, mood: (picked.includes(m) ? picked.filter((x) => x !== m) : [...picked, m]).join(",") });
  // Presets in their usual order, then the emoji I picked myself.
  const present = [...new Set([...moods, ...picked])];
  const moodChips = [...MOODS.filter((m) => present.includes(m.emoji)), ...present.filter((e) => !moodLabel(e)).map((e) => ({ emoji: e, label: null }))];
  return (
    <div className="flex flex-col gap-2" role="search" aria-label={tx("memories.filter.label")}>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-full flex-1 sm:min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input type="search" value={filters.q} onChange={(e) => onChange({ ...filters, q: e.target.value })} placeholder={tx("memories.filter.searchPlaceholder")} aria-label={tx("memories.filter.search")} className="pl-9" />
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {trips.length > 1 && <FilterPick value={filters.trip} onChange={(trip) => onChange({ ...filters, trip })} options={trips.map((t) => ({ value: t.id, label: t.title, count: 0 }))} all={tx("memories.filter.allTrips")} label={tx("memories.filter.trip")} className="sm:w-44" />}
          <FilterPick value={filters.country} onChange={(v) => onChange(withCountry(filters, v))} options={options.countries} all={tx("memories.filter.allCountries")} label={tx("memories.filter.country")} className="sm:w-44" />
          <FilterPick value={filters.city} onChange={(v) => onChange(withCity(filters, v))} options={cities} all={tx("memories.filter.allCities")} label={tx("memories.filter.city")} className="sm:w-40" />
          <FilterPick value={filters.year} onChange={(year) => onChange({ ...filters, year })} options={options.years} all={tx("memories.filter.allYears")} label={tx("memories.filter.year")} className="sm:w-28" />
          <FilterPick value={filters.tag} onChange={(tag) => onChange({ ...filters, tag })} options={options.tags.map((o) => ({ ...o, label: o.label.startsWith("#") ? o.label : `#${o.label}` }))} all={tx("memories.filter.allTags")} label={tx("memories.filter.tag")} className="sm:w-36" disabled={!options.tags.length && !filters.tag} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterChip active={filters.fav === "1"} onClick={() => onChange({ ...filters, fav: filters.fav ? "" : "1" })}>
          <Heart className={cn(filters.fav && "fill-current")} /> {tx("memories.filter.favourites")}
        </FilterChip>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <div role="group" aria-label={tx("memories.filter.type")} className="flex gap-1.5">
          {MEMORY_TYPES.map((t) => (
            <Tooltip key={t} content={MEMORY_TYPE_HINT[t]}>
              <FilterChip active={filters.type === t} onClick={() => onChange({ ...filters, type: filters.type === t ? "" : t })}>
                {MEMORY_TYPE_LABEL[t]}
              </FilterChip>
            </Tooltip>
          ))}
        </div>
        {moodChips.length > 0 && (
          <>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <div role="group" aria-label={tx("memories.filter.mood")} className="flex flex-wrap gap-1">
              {moodChips.map((m) => (
                <Tooltip key={m.emoji} content={m.label ?? m.emoji}>
                  <button
                    type="button"
                    aria-pressed={picked.includes(m.emoji)}
                    aria-label={m.label ?? m.emoji}
                    onClick={() => toggleMood(m.emoji)}
                    className={cn("grid size-8 place-items-center rounded-full text-base transition-colors max-md:size-10", picked.includes(m.emoji) ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-ink/5")}
                  >
                    <Emoji emoji={m.emoji} label={m.label ?? m.emoji} />
                  </button>
                </Tooltip>
              ))}
            </div>
          </>
        )}
      </div>
      {active && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted" aria-live="polite">
          <span className="num">
            {shown} of {tr("units.memories", { count: total })}
          </span>
          <button type="button" onClick={() => onChange(clearFilters(defaultTrip))} className="inline-flex items-center gap-1 font-medium text-accent">
            <X className="size-3.5" /> {tx("common.clearFilters")}
          </button>
        </p>
      )}
    </div>
  );
}
