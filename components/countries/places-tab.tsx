"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { ChevronDown, MapPin, Plus, Search } from "lucide-react";
import type { CityVM, PlaceVM } from "@/lib/data";
import { matchesName } from "@/lib/normalize-name";
import { findDuplicatePlaces, type PlaceLinks } from "@/lib/place-duplicates";
import { PLACE_STATUS_META } from "@/lib/status";
import { PLACE_STATUSES, type PlaceStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

import { EmptyState } from "@/components/common/empty-state";
import { SectionTitle } from "@/components/common/page-header";
import { DuplicateReview } from "@/components/places/duplicate-review";
import { PlaceRow } from "@/components/places/place-row";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";

export function PlacesTab({ countryId, cities, places, links }: { countryId: string; cities: CityVM[]; places: PlaceVM[]; links: Record<string, PlaceLinks> }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<PlaceStatus | "all">("all");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const duplicates = useMemo(() => findDuplicatePlaces(places), [places]);
  const flagged = useMemo(() => new Set(duplicates.flat().map((p) => p.id)), [duplicates]);
  const visible = places.filter((p) => (status === "all" || p.status === status) && matchesName(p.name, query));
  const searching = Boolean(query.trim());
  const groups = cities.map((c) => ({ city: c, places: visible.filter((p) => p.city_id === c.id) })).filter((g) => g.places.length > 0);
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const add = () => ws.openQuickAdd(cities.length ? { kind: "place", tripCountryId: countryId } : { kind: "city", tripCountryId: countryId });
  if (!places.length) {
    return <EmptyState icon={MapPin} title={t("countries.placesTab.emptyTitle")} description={cities.length ? t("countries.placesTab.emptyDescription") : t("countries.placesTab.needCity")} action={<Button onClick={add}><Plus /> {cities.length ? t("common.addPlace") : t("common.addCities")}</Button>} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle className="mb-0" action={<Button size="sm" onClick={add}><Plus /> {t("common.addPlace")}</Button>}>
        {tr("units.places", { count: places.length })}
      </SectionTitle>
      <DuplicateReview places={places} duplicates={duplicates} links={links} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("common.searchByName")} className="ps-9" aria-label={t("cities.places.searchByName")} />
        </div>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as PlaceStatus | "all")} aria-label={t("entry.table.colStatus")} className="sm:w-44">
          <option value="all">{t("common.anyStatus")}</option>
          {PLACE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PLACE_STATUS_META[s].label}
            </option>
          ))}
        </NativeSelect>
      </div>
      {groups.length ? (
        <div className="flex flex-col gap-3">
          {groups.map(({ city, places: rows }) => {
            // A search looks through every group, so a closed one can't hide a match.
            const open = searching || !closed.has(city.id);
            return (
              <section key={city.id} className="card overflow-hidden" aria-label={city.name}>
                <button type="button" aria-expanded={open} aria-controls={`places-${city.id}`} onClick={() => toggle(city.id)} disabled={searching} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-ink/[0.03] disabled:hover:bg-transparent">
                  <span className="min-w-0 flex-1 truncate font-semibold">{city.name}</span>
                  <span className="num shrink-0 text-xs text-muted">{tr("units.places", { count: rows.length })}</span>
                  <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
                </button>
                {open && (
                  <div id={`places-${city.id}`} className="divide-y divide-border border-t border-border p-2">
                    {rows.map((p) => (
                      <PlaceRow key={p.id} place={p} flagged={flagged.has(p.id)} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState compact icon={Search} title={t("common.noMatches")} description={t("countries.placesTab.noMatchHint")} />
      )}
    </div>
  );
}
