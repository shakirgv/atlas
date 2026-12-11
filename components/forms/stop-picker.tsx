"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Loader2, MapPin, Plus, Search, X } from "lucide-react";
import { FlagChip } from "@/components/common/flag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGeocode } from "@/hooks/use-geocode";
import { countryName, getCountry, searchCountries } from "@/lib/countries";
import type { DraftCity, DraftStop } from "@/lib/trip-plan";

/** How many picked countries are listed before the rest are folded away (a copied world tour has hundreds). */
const SHOWN = 12;

function CitySearch({ code, taken, onAdd }: { code: string; taken: string[]; onAdd: (city: DraftCity) => void }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const info = getCountry(code);
  const { results, loading, error } = useGeocode(query, { layer: "city", country: code, near: info ? { lat: info.latlng[0], lng: info.latlng[1] } : null });
  const have = new Set(taken.map((n) => n.toLowerCase()));
  const found = results.filter((r) => !have.has(r.name.toLowerCase())).slice(0, 6);
  const add = (city: DraftCity) => {
    onAdd(city);
    setQuery("");
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Input
          aria-label={t("trips.form.stopSearchCities", { country: countryName(code) })}
          placeholder={t("trips.form.stopCityName")}
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter picks the first match instead of submitting the whole trip.
            if (e.key !== "Enter") return;
            e.preventDefault();
            const r = found[0];
            if (r) add({ name: r.name, lat: r.lat, lng: r.lng });
          }}
        />
        {loading && <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
      </div>
      {query.trim().length >= 2 && !loading && (
        <ul className="overflow-hidden rounded-lg border border-border">
          {found.map((r) => (
            <li key={`${r.name}-${r.lat}-${r.lng}`}>
              <button type="button" onClick={() => add({ name: r.name, lat: r.lat, lng: r.lng })} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-ink/5 dark:hover:bg-white/5">
                <MapPin className="size-3.5 shrink-0 text-muted" />
                <span className="truncate">{r.label}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => add({ name: query.trim(), lat: null, lng: null })} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm text-muted hover:bg-ink/5 dark:hover:bg-white/5">
              <Plus className="size-3.5 shrink-0" /> {t("cities.addDialog.addWithoutPin", { name: query.trim() })}
            </button>
          </li>
        </ul>
      )}
      {error && <p className="text-xs text-muted">{error}</p>}
    </div>
  );
}

/** Countries in the order they are picked, each with its optional cities. */
export function StopPicker({ stops, onChange }: { stops: DraftStop[]; onChange: (stops: DraftStop[]) => void }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const picked = new Set(stops.map((s) => s.code));
  const matches = useMemo(() => (query.trim() ? searchCountries(query).slice(0, 8) : []), [query]);
  const add = (code: string) => {
    if (!picked.has(code)) onChange([...stops, { code, cities: [] }]);
    setQuery("");
  };
  const update = (index: number, stop: DraftStop) => onChange(stops.map((s, i) => (i === index ? stop : s)));
  const shown = all ? stops : stops.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          id="trip-countries"
          placeholder={t("common.searchCountries")}
          autoComplete="off"
          className="ps-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const first = matches.find((c) => !picked.has(c.cca2));
            if (first) add(first.cca2);
          }}
        />
      </div>
      {query.trim() && (
        <ul className="max-h-52 overflow-y-auto rounded-lg border border-border">
          {matches.length ? (
            matches.map((c) => (
              <li key={c.cca2}>
                <button type="button" disabled={picked.has(c.cca2)} onClick={() => add(c.cca2)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-ink/5 disabled:opacity-50 dark:hover:bg-white/5">
                  <span aria-hidden>{c.flag}</span>
                  <span className="truncate">{c.name}</span>
                  {picked.has(c.cca2) && <span className="ms-auto text-xs text-muted">{t("common.added")}</span>}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-sm text-muted">{t("trips.form.stopNoCountry")}</li>
          )}
        </ul>
      )}
      {stops.length > 0 && (
        <ol className="flex flex-col gap-2">
          {shown.map((stop, i) => (
            <li key={`${stop.sourceId ?? stop.code}-${i}`} className="rounded-xl border border-border bg-surface-2 p-2">
              <div className="flex items-center gap-2">
                <span className="num w-6 shrink-0 text-center text-xs text-muted">{i + 1}</span>
                <FlagChip code={stop.code} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{countryName(stop.code)}</span>
                <Button variant="ghost" size="sm" aria-expanded={searching === i} onClick={() => setSearching(searching === i ? null : i)}>
                  <Plus /> {t("common.city")}
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={t("common.removeNamed", { name: countryName(stop.code) })} onClick={() => (setSearching(null), onChange(stops.filter((_, x) => x !== i)))}>
                  <X />
                </Button>
              </div>
              {stop.cities.length > 0 && (
                <ul className="mt-1.5 flex flex-wrap gap-1.5 ps-8">
                  {stop.cities.map((city, c) => (
                    <li key={`${city.name}-${c}`} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface py-0.5 ps-2.5 pe-1 text-xs">
                      {city.name}
                      <button type="button" aria-label={t("common.removeNamed", { name: city.name })} onClick={() => update(i, { ...stop, cities: stop.cities.filter((_, x) => x !== c) })} className="grid size-5 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink">
                        <X className="size-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searching === i && (
                <div className="mt-2 ps-8">
                  <CitySearch code={stop.code} taken={stop.cities.map((c) => c.name)} onAdd={(city) => update(i, { ...stop, cities: [...stop.cities, city] })} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {stops.length > SHOWN && (
        <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)} className="self-start">
          {all ? t("common.showFewer") : t("common.showAllCount", { count: tr("units.countries", { count: stops.length }) })}
        </Button>
      )}
    </div>
  );
}
