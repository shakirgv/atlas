"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { SCOPE_NAMES, TRANSIT, TRIP_WIDE, type ScopeKey } from "@/lib/budget";
import { continentLabel, continentOfCountry, SEVEN_CONTINENTS } from "@/lib/continents";
import { matchesName } from "@/lib/normalize-name";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type ScopeOption = { key: ScopeKey; name: string; flag: string; countryCode?: string | null };

function Row({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-sm hover:bg-ink/5 dark:hover:bg-white/5">
      <span className={cn("grid size-4 shrink-0 place-items-center rounded border", checked ? "border-ink bg-ink text-bg" : "border-border")}>{checked && <Check className="size-3" />}</span>
      {children}
    </button>
  );
}

/** Pick countries and pseudo-scopes: searchable, the pseudo-scopes first, then countries by continent. */
export function ScopeFilter({ options, value, onChange, className }: { options: ScopeOption[]; value: Set<ScopeKey>; onChange: (v: Set<ScopeKey>) => void; className?: string }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const toggle = (k: ScopeKey) => onChange(new Set(value.has(k) ? [...value].filter((x) => x !== k) : [...value, k]));
  const countries = options.filter((o) => o.key !== TRANSIT && o.key !== TRIP_WIDE);
  const groups = useMemo(() => {
    const list = countries.filter((o) => !query.trim() || matchesName(o.name, query));
    const by = SEVEN_CONTINENTS.flatMap((c) => {
      const items = list.filter((o) => continentOfCountry(o.countryCode) === c);
      return items.length ? [{ name: continentLabel(c), items }] : [];
    });
    const rest = list.filter((o) => !continentOfCountry(o.countryCode));
    return rest.length ? [...by, { name: t("budget.scopes.other"), items: rest }] : by;
  }, [countries, query]);
  const grouped = countries.length > 6;
  const pseudo = [TRANSIT, TRIP_WIDE].filter((k) => !query.trim() || matchesName(SCOPE_NAMES[k as "transit"], query));
  const label = !value.size ? tr("budget.scopes.allPlaces") : value.size === 1 ? (options.find((o) => value.has(o.key))?.name ?? tr("units.places", { count: 1 })) : tr("units.places", { count: value.size });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" className={cn("min-w-0 justify-between font-normal", className)} aria-label={t("budget.scopes.filterLabel", { label })}>
          <span className="truncate">{label}</span>
          <ChevronDown className="text-muted" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-2 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("budget.capsCard.search")} className="ps-9" aria-label={t("budget.capsCard.search")} />
        </div>
        <div className="flex max-h-80 flex-col overflow-y-auto">
          {pseudo.map((k) => (
            <Row key={k} checked={value.has(k)} onToggle={() => toggle(k)}>
              {SCOPE_NAMES[k as "transit"]}
            </Row>
          ))}
          {groups.map((g) => {
            const all = g.items.every((o) => value.has(o.key));
            return (
              <div key={g.name} className="mt-1 flex flex-col">
                {grouped && (
                  <button
                    type="button"
                    onClick={() => onChange(new Set(all ? [...value].filter((k) => !g.items.some((o) => o.key === k)) : [...value, ...g.items.map((o) => o.key)]))}
                    className="flex items-center justify-between px-2 py-1 text-start text-[11px] font-semibold uppercase tracking-wide text-muted hover:text-ink"
                  >
                    {g.name}
                    <span className="font-normal normal-case tracking-normal">{all ? t("budget.scopes.clear") : t("common.all")}</span>
                  </button>
                )}
                {g.items.map((o) => (
                  <Row key={o.key} checked={value.has(o.key)} onToggle={() => toggle(o.key)}>
                    <span aria-hidden>{o.flag}</span> <span className="truncate">{o.name}</span>
                  </Row>
                ))}
              </div>
            );
          })}
          {!pseudo.length && !groups.length && <p className="px-2 py-4 text-center text-sm text-muted">{t("budget.scopes.noMatches")}</p>}
        </div>
        {value.size > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange(new Set())}>
            {t("budget.scopes.clear")}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
