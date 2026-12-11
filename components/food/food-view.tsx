"use client";
import { useMemo, useState } from "react";
import { Check, DatabaseZap, Download, Heart, Plus, Search, Soup, Sparkles, Utensils, UtensilsCrossed } from "lucide-react";
import { countryFlag, countryName } from "@/lib/countries";
import { DISH_CATEGORIES, DISH_CATEGORY_META, DISH_CSV_HEADER, DISH_STATUS_LABELS, dishCsvRow, filterDishes, foodStats, groupByCountry, NO_FILTERS, statsDishesOf, type DishCategory, type DishFilters, type DishStatus, type DishView } from "@/lib/food";
import { downloadText, toCsv } from "@/lib/csv";
import { todayIso } from "@/lib/dates";
import type { PhotoView } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { StatTile } from "@/components/common/stat-tile";
import { FlagChip } from "@/components/common/flag";
import { PageTransition } from "@/components/common/motion";
import { CLOSED, DishCard, DishDialogsHost, MustTryCard, type DishDialogs } from "./must-try";
import { COUNTRY_OPTIONS } from "./tried-sheet";
import { compareText } from "@/lib/format";

const ALL = "all";
type StatusFilter = DishStatus | typeof ALL;

export type FoodPageData = { missing: boolean; dishes: DishView[]; photos: Record<string, PhotoView[]>; aiOn: boolean; focusCountry: string | null; initial: { country: string | null; status: DishStatus | null } };

export function FoodView({ data }: { data: FoodPageData }) {
  const { dishes, photos, aiOn } = data;
  const [state, setState] = useState<DishDialogs>(CLOSED);
  const [filters, setFilters] = useState<DishFilters>({ ...NO_FILTERS, country: data.initial.country, status: data.initial.status });
  const [mustTry, setMustTry] = useState<string>(data.initial.country ?? data.focusCountry ?? dishes.at(-1)?.country_code ?? "");
  const stats = useMemo(() => foodStats(statsDishesOf(dishes)), [dishes]);
  const shown = useMemo(() => filterDishes(dishes, filters), [dishes, filters]);
  const groups = useMemo(() => groupByCountry(shown, countryName), [shown]);
  const totals = useMemo(() => new Map(groupByCountry(dishes, countryName).map((g) => [g.code, g])), [dishes]);
  const countryOptions = useMemo(() => [{ value: ALL, label: "All countries" }, ...[...totals.keys()].map((c) => ({ value: c, label: countryName(c), prefix: countryFlag(c) })).sort((a, b) => compareText(a.label, b.label))], [totals]);
  const set = <K extends keyof DishFilters>(k: K, v: DishFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered = filters.country || filters.category || filters.status || filters.minRating || filters.query?.trim();

  if (data.missing) {
    return (
      <PageTransition>
        <PageHeader eyebrow="Track" title="Food" />
        <EmptyState icon={DatabaseZap} title="One more SQL step" description="Run supabase/migrations/034_food.sql in the Supabase SQL editor, then reload. Until then the Food log can't save dishes." />
      </PageTransition>
    );
  }

  const exportCsv = () => downloadText(toCsv([DISH_CSV_HEADER, ...shown.map((d) => dishCsvRow(d, countryName))]), `atlas-food-${todayIso()}.csv`);

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Track"
        title="Food"
        description="Dishes to try in every country, and the ones you tried: where, when and how good."
        actions={
          <>
            {dishes.length > 0 && (
              <Button variant="ghost" onClick={exportCsv}>
                <Download /> Export CSV
              </Button>
            )}
            <Button variant="secondary" onClick={() => setState({ ...CLOSED, edit: "new" })}>
              <Plus /> Add a dish
            </Button>
            <Button onClick={() => setState({ ...CLOSED, tried: null })}>
              <Check /> Tried a dish
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Utensils} label="Dishes tried" value={stats.tried} sub={stats.toTry === 1 ? "1 to try" : `${stats.toTry} to try`} tone="var(--visited)" />
        <StatTile icon={Soup} label="Cuisines tasted" value={stats.cuisines.length} sub={stats.cuisines.slice(0, 8).map(countryFlag).join(" ") || "None yet"} tone="var(--accent)" />
        <StatTile icon={Heart} label="Favorites" value={stats.favorites.length} sub="Rated 5 stars" tone="var(--planned)" />
        <StatTile icon={UtensilsCrossed} label="Street food" value={stats.streetFood} sub="tried" tone="var(--wishlist)" />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-muted">Must-try list for</span>
          <Combobox value={mustTry} onChange={setMustTry} options={COUNTRY_OPTIONS} placeholder="Pick a country" searchPlaceholder="Search countries" emptyText="No such country" aria-label="Must-try list for country" className="w-60" />
        </div>
        {mustTry ? (
          <MustTryCard countryCode={mustTry} dishes={dishes} photos={photos} aiOn={aiOn} compact />
        ) : (
          <p className="card p-5 text-sm text-muted">
            <Sparkles className="mr-1.5 inline size-4 text-accent" aria-hidden />
            Pick a country to see its must-try dishes{aiOn ? ", or let AI suggest them" : ""}.
          </p>
        )}
      </div>

      {dishes.length === 0 ? (
        <EmptyState icon={UtensilsCrossed} title="Your Food log is empty" description="Add a dish you want to try, log one you just had, or pick a country above for its must-try list." />
      ) : (
        <section className="flex flex-col gap-4" aria-label="All dishes">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input value={filters.query ?? ""} onChange={(e) => set("query", e.target.value)} placeholder="Search dishes" aria-label="Search dishes" className="pl-9" />
            </div>
            <Combobox value={filters.country ?? ALL} onChange={(v) => set("country", v === ALL ? null : v)} options={countryOptions} placeholder="All countries" searchPlaceholder="Search countries" emptyText="No such country" aria-label="Country" className="w-48" />
            <NativeSelect value={filters.category ?? ALL} onChange={(e) => set("category", e.target.value === ALL ? null : (e.target.value as DishCategory))} aria-label="Category" className="w-44">
              <option value={ALL}>All categories</option>
              {DISH_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {DISH_CATEGORY_META[c].label}
                </option>
              ))}
            </NativeSelect>
            <Segmented<StatusFilter>
              value={filters.status ?? ALL}
              onChange={(v) => set("status", v === ALL ? null : v)}
              options={[
                { value: ALL, label: "All" },
                { value: "to_try", label: DISH_STATUS_LABELS.to_try },
                { value: "tried", label: DISH_STATUS_LABELS.tried },
              ]}
            />
            <NativeSelect value={String(filters.minRating ?? 0)} onChange={(e) => set("minRating", Number(e.target.value) || null)} aria-label="Rating" className="w-36">
              <option value="0">Any rating</option>
              <option value="3">3 stars and up</option>
              <option value="4">4 stars and up</option>
              <option value="5">5 stars</option>
            </NativeSelect>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            )}
          </div>
          {groups.length === 0 ? (
            <p className="text-sm text-muted">No dishes match.</p>
          ) : (
            groups.map((g) => {
              const all = totals.get(g.code)!;
              return (
                <section key={g.code} aria-labelledby={`food-${g.code}`} className="flex flex-col gap-3">
                  <h2 id={`food-${g.code}`} className="flex items-center gap-2.5 text-lg font-semibold">
                    <FlagChip code={g.code} size="sm" />
                    {countryName(g.code)}
                    <span className="num text-sm font-normal text-muted">
                      {all.tried} / {all.total} tried
                    </span>
                  </h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {g.dishes.map((d) => (
                      <DishCard key={d.id} d={d} onOpen={() => setState({ ...CLOSED, edit: d })} onTried={() => setState({ ...CLOSED, tried: d })} />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </section>
      )}

      <DishDialogsHost state={state} setState={setState} dishes={dishes} photos={photos} defaults={{ countryCode: filters.country ?? (mustTry || null) }} triedPreset={{ countryCode: filters.country ?? null }} />
    </PageTransition>
  );
}
