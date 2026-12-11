"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { ChevronDown, LayoutGrid, List, Plane, Plus, Search } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { groupTrips, searchTrips, TRIP_SORTS, TRIP_VIEWS, type TripListItem, type TripSection, type TripSort } from "@/lib/trip-list";
import { cn } from "@/lib/utils";
import { TripCard, TripRow } from "./trip-card";

const SORT_LABELS: Record<TripSort, string> = { get start() { return tr("trips.toolbar.sortStart"); }, get name() { return tr("trips.toolbar.sortName"); }, get created() { return tr("trips.toolbar.sortCreated"); } };

export function TripsView({ trips, baseCurrency }: { trips: TripListItem[]; baseCurrency: string }) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [query, setQuery] = useState("");
  const [view, setView] = useStoredChoice("atlas.trips.view", TRIP_VIEWS);
  const [sort, setSort] = useStoredChoice("atlas.trips.sort", TRIP_SORTS);
  const [showArchived, setShowArchived] = useState(false);
  const sections = groupTrips(searchTrips(trips, query), sort);
  // A search should show what it found, even in the folded section.
  const open = (s: TripSection) => s.key !== "archived" || showArchived || query.trim() !== "";

  return (
    <PageTransition>
      <PageHeader
        eyebrow={tx("trips.eyebrow")}
        title={tx("trips.pageTitle")}
        description={tx("trips.description")}
        actions={
          <Button onClick={() => ws.openQuickAdd("trip")}>
            <Plus /> {tx("trips.newTrip")}
          </Button>
        }
      />
      {!trips.length ? (
        <EmptyState
          icon={Plane}
          title={tx("trips.empty.title")}
          description={tx("trips.empty.description")}
          action={
            <Button onClick={() => ws.openQuickAdd("trip")}>
              <Plus /> {tx("trips.empty.action")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-60">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input type="search" aria-label={tx("trips.toolbar.searchLabel")} placeholder={tx("trips.toolbar.searchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} className="ps-9" />
            </div>
            <NativeSelect aria-label={tx("trips.toolbar.sortLabel")} value={sort} onChange={(e) => setSort(e.target.value as TripSort)} className="w-40 max-sm:flex-1">
              {TRIP_SORTS.map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: "grid", label: tx("trips.toolbar.viewGrid"), icon: <LayoutGrid /> },
                { value: "list", label: tx("trips.toolbar.viewList"), icon: <List /> },
              ]}
            />
          </div>

          {!sections.length && <EmptyState compact icon={Search} title={tx("trips.noResults.title")} description={tx("trips.noResults.description", { query: query.trim() })} />}

          {sections.map((s) => (
            <section key={s.key} aria-labelledby={`trips-${s.key}`}>
              <h2 id={`trips-${s.key}`} className="mb-3 flex items-center gap-2 text-xl font-semibold">
                {s.key === "archived" ? (
                  <button type="button" aria-expanded={open(s)} onClick={() => setShowArchived((v) => !v)} className="flex items-center gap-2 rounded-lg text-muted hover:text-ink">
                    <ChevronDown className={cn("size-5 transition-transform", !open(s) && "-rotate-90")} />
                    {s.title}
                  </button>
                ) : (
                  s.title
                )}
                <span className="num text-sm font-normal text-muted">{s.trips.length}</span>
              </h2>
              {open(s) &&
                (view === "grid" ? (
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {s.trips.map((t) => (
                      <TripCard key={t.id} trip={t} baseCurrency={baseCurrency} />
                    ))}
                  </div>
                ) : (
                  <ul className="card divide-y divide-border overflow-hidden">
                    {s.trips.map((t) => (
                      <TripRow key={t.id} trip={t} baseCurrency={baseCurrency} />
                    ))}
                  </ul>
                ))}
            </section>
          ))}
        </div>
      )}
    </PageTransition>
  );
}
