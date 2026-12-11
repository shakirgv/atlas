"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState, useTransition } from "react";
import { ChevronDown, Globe2, Pencil, Search } from "lucide-react";
import { toast } from "sonner";
import { setTransitCap } from "@/actions/budget";
import { capBar, continentOfScope, searchCountryBudgets, TOP_COUNTRIES, TRANSIT, type CapSummary, type ScopeTotals } from "@/lib/budget";
import { continentLabel, SEVEN_CONTINENTS } from "@/lib/continents";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";

/** Spent (solid), planned (lighter), free space, and the cap marker; past the marker the bar turns red. */
export function CapBar({ spent, planned, cap, className }: { spent: number; planned: number; cap: number; className?: string }) {
  const b = capBar({ spent, planned, cap });
  return (
    <div className={cn("relative h-2.5 w-full rounded-full bg-ink/8 dark:bg-white/8", className)} role="img" aria-label={`${Math.round(b.spent)}% spent, ${Math.round(b.planned)}% planned${b.over ? ", over the cap" : ""}`}>
      <div className="absolute inset-y-0 start-0 flex w-full overflow-hidden rounded-full">
        <span className="h-full shrink-0" style={{ width: `${b.spent}%`, background: "var(--visited)" }} />
        <span className="h-full shrink-0" style={{ width: `${b.planned}%`, background: "color-mix(in srgb, var(--planned) 55%, transparent)" }} />
      </div>
      {b.over && b.overFrom !== null && <span className="absolute inset-y-0 end-0 rounded-r-full bg-danger" style={{ left: `${b.overFrom}%` }} />}
      {b.marker !== null && <span className="absolute -inset-y-1 w-0.5 rounded-full bg-ink" style={{ left: `calc(${b.marker}% - 1px)` }} aria-hidden />}
    </div>
  );
}

/** "AZN 0 spent · AZN 2,660 planned / AZN 2,700", or "AZN 800 over". */
export function CapLine({ s, currency }: { s: Pick<ScopeTotals, "spent" | "planned" | "cap" | "over">; currency: string }) {
  const money = (n: number) => formatMoney(n, currency);
  return (
    <span className="num text-xs text-muted">
      {tr("budget.capsCard.capLine", { spent: money(s.spent), planned: money(s.planned), cap: money(s.cap) })}
      {s.over > 0 && <span className="ms-1.5 font-semibold text-danger">{tr("budget.capsCard.over", { amount: money(s.over) })}</span>}
    </span>
  );
}

function CapRow({ s, currency }: { s: ScopeTotals; currency: string }) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
        <span className="min-w-0 font-medium">
          {s.flag} {s.name}
        </span>
        <CapLine s={s} currency={currency} />
      </div>
      <CapBar spent={s.spent} planned={s.planned} cap={s.cap} />
    </li>
  );
}

function TransitCapEditor({ tripId, cap, currency }: { tripId: string; cap: number; currency: string }) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(cap ? String(cap) : "");
  const [pending, start] = useTransition();
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-xs font-medium text-accent">
        <Pencil className="size-3" /> {cap ? t("budget.capsCard.editTransitCap") : t("budget.capsCard.setTransitCap")}
      </button>
    );
  }
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await setTransitCap(tripId, value.replace(",", ".") || null);
          if (!res.ok) return void toast.error(res.error);
          setEditing(false);
        });
      }}
    >
      <Input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t("budget.countryCapsTexts.cap", { currency })} aria-label={t("budget.capsCard.transitCapLabel", { currency })} className="h-8 w-32" />
      <Button type="submit" size="sm" disabled={pending}>
        {t("common.save")}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
        {t("common.cancel")}
      </Button>
    </form>
  );
}

type Grouping = "list" | "continent";

/**
 * The caps as parts of the trip budget: one line of how they add up, a bar per cap (planned included), the
 * over-cap ones first. A big trip shows the top ten, with "Show all", search and continent groups.
 */
export function CountryCaps({ scopes, caps, totalBudget, currency, tripId, transitCap = 0 }: { scopes: ScopeTotals[]; caps: CapSummary; totalBudget: number; currency: string; tripId?: string | null; transitCap?: number }) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [grouping, setGrouping] = useState<Grouping>("list");
  const money = (n: number) => formatMoney(n, currency);
  const countries = scopes.filter((s) => s.kind === "country");
  const cappedCountries = caps.rows.filter((r) => r.kind === "country");
  const transit = scopes.find((s) => s.key === TRANSIT);
  const big = countries.length > TOP_COUNTRIES;
  const searching = query.trim().length > 0;
  const rows = searching ? searchCountryBudgets(countries, query) : open || !big ? caps.rows : caps.rows.slice(0, TOP_COUNTRIES);
  const byContinent = useMemo(
    () =>
      SEVEN_CONTINENTS.flatMap((c) => {
        const list = caps.rows.filter((r) => continentOfScope(r) === c);
        return list.length ? [{ name: continentLabel(c), list }] : [];
      }),
    [caps.rows],
  );

  const parts = [
    cappedCountries.length === 1 ? tr("budget.capsCard.countryCap", { name: cappedCountries[0]!.name, amount: money(cappedCountries[0]!.cap) }) : cappedCountries.length ? tr("budget.capsCard.countryCapsTotal", { count: cappedCountries.length, amount: money(cappedCountries.reduce((s, r) => s + r.cap, 0)) }) : tr("budget.capsCard.noCaps"),
    tr("budget.capsCard.transit", { amount: transitCap ? money(transitCap) : "—" }),
    tr("budget.capsCard.unassigned", { amount: caps.unassigned ? money(caps.unassigned) : "—" }),
  ];

  return (
    <div className="flex flex-col gap-3">
      {totalBudget > 0 && (
        <p className="num text-xs text-muted" aria-label={t("budget.capsCard.breakdown")}>
          {parts.join(" + ")}
        </p>
      )}
      {caps.note && (
        <p className="rounded-lg bg-planned-soft px-2.5 py-1.5 text-xs">
          {caps.note.kind === "capsOverBudget" ? t("budget.capsCard.capsOverBudget", { amount: money(caps.note.amount) }) : t("budget.countryCapsTexts.plannedCostsAreOutsideAny", { amount: money(caps.note.amount) })}
        </p>
      )}
      {!caps.rows.length ? (
        <p className="text-sm text-muted">{t("budget.caps.hint")}</p>
      ) : (
        <>
          {(big || caps.rows.length > TOP_COUNTRIES) && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-40 flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("budget.capsCard.search")} className="ps-9" aria-label={t("budget.caps.search")} />
              </div>
              <Segmented size="sm" value={grouping} onChange={setGrouping} options={[{ value: "list", label: t("budget.capsCard.top") }, { value: "continent", label: t("budget.capsCard.byContinent"), icon: <Globe2 /> }]} />
            </div>
          )}
          {grouping === "continent" && !searching ? (
            <div className="flex max-h-96 flex-col gap-2 overflow-y-auto pe-2">
              {byContinent.map((g) => (
                <details key={g.name} className="group rounded-lg border border-border px-3 py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">
                    {g.name}
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {tr("units.caps", { count: g.list.length })}
                      {g.list.some((r) => r.over > 0) && <span className="font-semibold text-danger">{t("budget.capsCard.over", { amount: g.list.filter((r) => r.over > 0).length })}</span>}
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                    </span>
                  </summary>
                  <ul className="mt-3 flex flex-col gap-3">
                    {g.list.map((s) => (
                      <CapRow key={s.key} s={s} currency={currency} />
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          ) : rows.length ? (
            <ul className={cn("flex flex-col gap-3", (searching || open) && "max-h-96 overflow-y-auto pe-2")}>
              {rows.map((s) =>
                s.cap > 0 ? (
                  <CapRow key={s.key} s={s} currency={currency} />
                ) : (
                  <li key={s.key} className="flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {s.flag} {s.name}
                    </span>
                    <span className="text-xs text-muted">{t("budget.caps.noCap")}</span>
                  </li>
                ),
              )}
            </ul>
          ) : (
            <EmptyState compact icon={Search} title={t("budget.capsCard.noMatches")} description={t("budget.caps.noMatch")} />
          )}
          {!searching && grouping === "list" && caps.rows.length > TOP_COUNTRIES && (
            <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
              {open ? t("budget.capsCard.showLess") : t("budget.capsCard.showAll", { count: caps.rows.length })}
            </Button>
          )}
        </>
      )}
      {transit && !transit.cap && transit.committed > 0 && <p className="num text-xs text-muted">{tr("budget.capsCard.transitNoCap", { amount: money(transit.committed) })}</p>}
      {tripId && <TransitCapEditor tripId={tripId} cap={transitCap} currency={currency} />}
    </div>
  );
}
