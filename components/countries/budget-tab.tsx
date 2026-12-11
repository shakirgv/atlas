"use client";
import { useTranslations } from "next-intl";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Search, Wallet } from "lucide-react";
import { estimateGroups, type EstimateGroup } from "@/lib/budget";
import { BUDGET_COLUMNS, CARD_LIMIT, categoryBreakdown, cityRows, itemsByCategory, localAmount, budgetTotals } from "@/lib/country-budget";
import type { CityVM, CountryVM } from "@/lib/data";
import { daysBetween } from "@/lib/dates";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { EXPENSE_CATEGORY_META, formatMoney } from "@/lib/money";
import type { Expense, ExpenseCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { EmptyState } from "@/components/common/empty-state";
import { SectionTitle } from "@/components/common/page-header";
import { ExpenseRow } from "@/components/budget/expense-row";
import { ExpenseSheet } from "@/components/forms/expense-sheet";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Progress, Segmented } from "@/components/ui/misc";
import { LegCostsCard } from "@/components/budget/leg-costs-card";
import { unpricedLegs, unpricedWarning, type LegCost } from "@/lib/leg-costs";

/** The local-currency equivalent of an amount in the base currency, from the cached rate. */
export type LocalRate = { rate: number; code: string } | null;

function Local({ amount, fx, className }: { amount: number; fx: LocalRate; className?: string }) {
  const text = fx ? localAmount(amount, fx.rate, fx.code) : null;
  return text ? <span className={cn("num text-xs font-normal text-muted", className)}>{text}</span> : null;
}

function Tile({ label, value, note, children }: { label: string; value: React.ReactNode; note?: string; children?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="num break-words font-display text-2xl font-semibold">{value}</p>
      {note && <p className="num mt-0.5 text-xs text-muted">{note}</p>}
      {children}
    </div>
  );
}

function CategoryIcon({ category }: { category: string }) {
  const key = category as ExpenseCategory;
  const Icon = EXPENSE_CATEGORY_ICON[key] ?? EXPENSE_CATEGORY_ICON.other;
  const meta = EXPENSE_CATEGORY_META[key] ?? EXPENSE_CATEGORY_META.other;
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ background: `${meta.color}22` }}>
      <Icon className="size-3.5" style={{ color: meta.color }} />
    </span>
  );
}

function ItemButton({ e, money, fx, city, onEdit }: { e: Expense; money: (n: number) => string; fx: LocalRate; city?: string | null; onEdit: (e: Expense) => void }) {
  const label = e.title || (EXPENSE_CATEGORY_META[e.category as ExpenseCategory] ?? EXPENSE_CATEGORY_META.other).label;
  return (
    <button type="button" onClick={() => onEdit(e)} className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm text-muted hover:bg-ink/[0.03] hover:text-ink">
      <span className="min-w-0 truncate">
        {label}
        {city && <span className="text-xs"> · {city}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="num text-xs">{money(Number(e.amount_base))}</span>
        <Local amount={Number(e.amount_base)} fx={fx} className="text-[11px]" />
      </span>
    </button>
  );
}

function EstimateCard({ group, money, fx, onAdd, onEdit }: { group: EstimateGroup; money: (n: number) => string; fx: LocalRate; onAdd: () => void; onEdit: (e: Expense) => void }) {
  const t = useTranslations();
  const countryLevel = group.cityId === null;
  return (
    <section className="card p-4" aria-label={group.name}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-semibold">{group.name}</h3>
          {countryLevel && <p className="text-xs text-muted">{t("countries.budgetTab.countryCostsHint")}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {group.total > 0 && (
            <span className="flex flex-col items-end">
              <span className="num text-sm font-medium">{money(group.total)}</span>
              <Local amount={group.total} fx={fx} />
            </span>
          )}
          <Button size="sm" variant="secondary" onClick={onAdd} aria-label={t("countries.budgetTab.addEstimateFor", { city: group.name })}>
            <Plus /> {t("common.add")}
          </Button>
        </div>
      </div>
      {group.categories.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {group.categories.map(({ category, total, items }) => (
            <li key={category}>
              <div className="flex items-center gap-2 text-sm font-medium">
                <CategoryIcon category={category} />
                <span className="min-w-0 flex-1 truncate">{(EXPENSE_CATEGORY_META[category] ?? EXPENSE_CATEGORY_META.other).label}</span>
                <span className="num shrink-0">{money(total)}</span>
              </div>
              <ul className="ml-9 mt-1 flex flex-col">
                {items.map((e) => (
                  <li key={e.id}>
                    <ItemButton e={e} money={money} fx={fx} onEdit={onEdit} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One horizontal bar split by category, with a legend that names each part. */
function CategoryBar({ parts, money }: { parts: { category: string; total: number }[]; money: (n: number) => string }) {
  const t = useTranslations();
  const sum = parts.reduce((s, p) => s + p.total, 0);
  if (!sum) return <p className="text-sm text-muted">{t("countries.budgetTab.noEstimatesBar")}</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-2" role="img" aria-label={t("countries.budgetTab.byCategoryLabel")}>
        {parts.map((p) => (
          <span key={p.category} style={{ width: `${(p.total / sum) * 100}%`, background: (EXPENSE_CATEGORY_META[p.category as ExpenseCategory] ?? EXPENSE_CATEGORY_META.other).color }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {parts.map((p) => {
          const meta = EXPENSE_CATEGORY_META[p.category as ExpenseCategory] ?? EXPENSE_CATEGORY_META.other;
          return (
            <li key={p.category} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: meta.color }} />
              {meta.label} <span className="num text-muted">{money(p.total)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const VIEWS = ["city", "category"] as const;
type Sort = "route" | "total";

/** Cities as table rows (route order), categories as columns. A row opens its line items in place. */
function CityTable({ groups, money, fx, onEdit, onAdd, initialQuery = "" }: { groups: EstimateGroup[]; money: (n: number) => string; fx: LocalRate; onEdit: (e: Expense) => void; onAdd: (g: EstimateGroup) => void; initialQuery?: string }) {
  const t = useTranslations();
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<Sort>("route");
  const [open, setOpen] = useState<string | null>(null);
  const all = useMemo(() => cityRows(groups), [groups]);
  const rows = all.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));
  if (sort === "total") rows.sort((a, b) => b.total - a.total);
  const columns = BUDGET_COLUMNS.filter((c) => all.some((r) => r.byColumn[c] > 0));
  const sum = (pick: (r: (typeof all)[number]) => number) => all.reduce((s, r) => s + pick(r), 0);
  return (
    <section className="card overflow-hidden" aria-label={t("countries.budgetTab.estimatesByCity")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("countries.budgetTab.searchCities")} aria-label={t("countries.budgetTab.searchCities")} className="pl-9" />
        </div>
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("countries.budgetTab.sortCities")} className="w-auto">
          <option value="route">{t("countries.sortRoute")}</option>
          <option value="total">{t("countries.budgetTab.sortTotal")}</option>
        </NativeSelect>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="px-3 py-2 font-medium">{t("countries.budgetTab.city")}</th>
              {columns.map((c) => (
                <th key={c} className="px-3 py-2 text-right font-medium">
                  {EXPENSE_CATEGORY_META[c].label}
                </th>
              ))}
              <th className="px-3 py-2 text-right font-medium">{t("countries.budgetTab.total")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const expanded = open === r.cityId;
              const group = groups.find((g) => g.cityId === r.cityId)!;
              return (
                <Fragment key={r.cityId}>
                  <tr className="cursor-pointer border-b border-border hover:bg-ink/[0.03]" onClick={() => setOpen(expanded ? null : r.cityId)}>
                    <td className="px-3 py-2 font-medium">
                      <button type="button" aria-expanded={expanded} className="inline-flex items-center gap-1 text-left" onClick={(e) => (e.stopPropagation(), setOpen(expanded ? null : r.cityId))}>
                        {expanded ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
                        {r.name}
                      </button>
                    </td>
                    {columns.map((c) => (
                      <td key={c} className="num px-3 py-2 text-right">
                        {r.byColumn[c] ? money(r.byColumn[c]) : <span className="text-muted">—</span>}
                      </td>
                    ))}
                    <td className="num px-3 py-2 text-right font-semibold">
                      {money(r.total)}
                      <Local amount={r.total} fx={fx} className="block" />
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b border-border bg-surface-2/50">
                      <td colSpan={columns.length + 2} className="px-3 py-2">
                        {r.items.length ? (
                          <ul className="flex flex-col">
                            {r.items.map((e) => (
                              <li key={e.id}>
                                <ItemButton e={e} money={money} fx={fx} onEdit={onEdit} />
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="px-2 py-1 text-sm text-muted">{t("countries.budgetTab.noCityEstimates", { city: r.name })}</p>
                        )}
                        <Button size="sm" variant="secondary" className="mt-1" onClick={() => onAdd(group)}>
                          <Plus /> {t("countries.budgetTab.addEstimateFor", { city: r.name })}
                        </Button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-4 text-center text-sm text-muted">
                  {t("countries.budgetTab.noCityMatch", { query })}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="px-3 py-2">{t("countries.budgetTab.allCities")}</td>
              {columns.map((c) => (
                <td key={c} className="num px-3 py-2 text-right">
                  {money(sum((r) => r.byColumn[c]))}
                </td>
              ))}
              <td className="num px-3 py-2 text-right">{money(sum((r) => r.total))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function ByCategory({ groups, money, fx, onEdit }: { groups: EstimateGroup[]; money: (n: number) => string; fx: LocalRate; onEdit: (e: Expense) => void }) {
  const t = useTranslations();
  const cats = itemsByCategory(groups);
  if (!cats.length) return <EmptyState compact icon={Wallet} title={t("countries.budgetTab.noCityEstimatesTitle")} description={t("countries.budgetTab.noCityEstimatesBody")} />;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {cats.map((c) => (
        <section key={c.category} className="card p-4" aria-label={EXPENSE_CATEGORY_META[c.category].label}>
          <div className="flex items-center gap-2 font-semibold">
            <CategoryIcon category={c.category} />
            <span className="min-w-0 flex-1 truncate">{EXPENSE_CATEGORY_META[c.category].label}</span>
            <span className="flex flex-col items-end">
              <span className="num text-sm">{money(c.total)}</span>
              <Local amount={c.total} fx={fx} />
            </span>
          </div>
          <ul className="ml-9 mt-1 flex flex-col">
            {c.items.map(({ expense, city }) => (
              <li key={expense.id}>
                <ItemButton e={expense} money={money} fx={fx} city={city} onEdit={onEdit} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The cap, what I expect to spend and what I have spent are three different numbers, so each gets its own tile. */
export function BudgetTab({ country, cities, expenses, baseCurrency, legCosts = [], fx = null, focusCityId = null }: { country: CountryVM; cities: CityVM[]; expenses: Expense[]; baseCurrency: string; legCosts?: LegCost[]; fx?: LocalRate; /** From the city page: the budget opens on this city. */ focusCityId?: string | null }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const [editing, setEditing] = useState<Expense | null>(null);
  const [view, setView] = useStoredChoice("atlas-country-budget-view", VIEWS);
  const money = (n: number) => formatMoney(n, baseCurrency);
  const spent = expenses.filter((e) => e.kind === "actual");
  const { spent: spentTotal, estimated, cap } = budgetTotals(expenses, legCosts, country.budget);
  const legWarning = unpricedWarning(unpricedLegs(legCosts));
  const stayDays = Math.max(1, daysBetween(country.arrive_date, country.depart_date));
  const hasDates = Boolean(country.arrive_date && country.depart_date);
  // An estimate that prices a leg is listed under "Getting here & back", not again below.
  const groups = useMemo(() => {
    const legExpenseIds = new Set(legCosts.map((l) => l.expenseId).filter(Boolean));
    return estimateGroups(expenses.filter((e) => !legExpenseIds.has(e.id)), cities);
  }, [expenses, cities, legCosts]);
  const countryGroup = groups.find((g) => g.cityId === null)!;
  const [onlyCity, setOnlyCity] = useState<string | null>(focusCityId && cities.some((c) => c.id === focusCityId) ? focusCityId : null);
  const cityGroups = groups.filter((g) => g.cityId !== null && (!onlyCity || g.cityId === onlyCity));
  const parts = useMemo(() => categoryBreakdown(expenses, legCosts), [expenses, legCosts]);
  const addEstimate = (group: EstimateGroup) =>
    ws.openQuickAdd({ kind: "expense", tripCountryId: country.id, preset: { kind: "planned", cityId: group.cityId, category: group.cityId ? "food" : "flights" } });
  const left = cap - estimated;
  const table = cities.length > CARD_LIMIT;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label={t("countries.detail.budgetCap")} value={cap ? money(cap) : "Not set"} note={cap ? undefined : t("countries.budgetTab.setUnderEdit")}>
          {cap > 0 && <Local amount={cap} fx={fx} />}
        </Tile>
        <Tile label={t("countries.budgetTab.estimatedCosts")} value={money(estimated)} note={cap && estimated ? (left >= 0 ? t("countries.budgetTab.underCap", { amount: money(left) }) : t("countries.budgetTab.overCap", { amount: money(-left) })) : undefined}>
          <Local amount={estimated} fx={fx} />
          {legWarning && <p className="mt-1 text-xs text-[#b57a14] dark:text-planned">{legWarning}</p>}
        </Tile>
        <Tile label={t("countries.detail.spent")} value={money(spentTotal)} note={cap ? t("countries.budgetTab.cap", { round: Math.round((spentTotal / cap) * 100) }) : undefined}>
          <Local amount={spentTotal} fx={fx} />
          {cap > 0 && <Progress className="mt-2" value={(spentTotal / cap) * 100} color={spentTotal > cap ? "var(--danger)" : "var(--visited)"} />}
        </Tile>
      </div>

      <section className="card mt-4 flex flex-col gap-3 p-4" aria-label={t("countries.budgetTab.summary")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">{t("countries.budgetTab.whereItGoes")}</h3>
          {hasDates && estimated > 0 && (
            <p className="num text-sm">
              <span className="text-muted">{t("countries.budgetTab.averagePerDay")} </span>
              <span className="font-semibold">{money(estimated / stayDays)}</span> <Local amount={estimated / stayDays} fx={fx} />
            </p>
          )}
        </div>
        <CategoryBar parts={parts} money={money} />
      </section>

      <div className="mt-6">
        <SectionTitle
          action={
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "city", label: t("countries.budgetTab.byCity") },
                { value: "category", label: t("countries.budgetTab.byCategory") },
              ]}
            />
          }
        >
          {t("countries.budgetTab.estimatedCosts")}
        </SectionTitle>
        {/* Costs for the whole country, "Getting here & back" first, stay apart from the cities. */}
        <div className="grid items-start gap-4 lg:grid-cols-2" data-testid="estimate-groups">
          <LegCostsCard legs={legCosts} money={money} tripId={country.trip_id} tripCountryId={country.id} baseCurrency={baseCurrency} fallbackDate={country.arrive_date} />
          <EstimateCard group={countryGroup} money={money} fx={fx} onAdd={() => addEstimate(countryGroup)} onEdit={setEditing} />
        </div>
        {onlyCity && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm" data-testid="budget-city-filter">
            <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium">{t("countries.budgetTab.showing", { find: cities.find((c) => c.id === onlyCity)?.name ?? "" })}</span>
            <button type="button" onClick={() => setOnlyCity(null)} className="font-medium text-accent">
              {t("countries.budgetTab.showAllCities")}
            </button>
          </p>
        )}
        <div className="mt-4">
          {view === "category" ? (
            <ByCategory groups={cityGroups} money={money} fx={fx} onEdit={setEditing} />
          ) : table && !onlyCity ? (
            <CityTable groups={cityGroups} money={money} fx={fx} onEdit={setEditing} onAdd={addEstimate} />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {cityGroups.map((g) => (
                <EstimateCard key={g.cityId} group={g} money={money} fx={fx} onAdd={() => addEstimate(g)} onEdit={setEditing} />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-6">
        <SectionTitle action={<Button size="sm" onClick={() => ws.openQuickAdd({ kind: "expense", tripCountryId: country.id })}><Plus /> {t("common.addExpense")}</Button>}>{t("countries.detail.spent")}</SectionTitle>
        {spent.length ? (
          <ul className="card divide-y divide-border px-4">
            {spent.map((e) => (
              <ExpenseRow key={e.id} e={e} base={baseCurrency} />
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={Wallet} title={t("countries.budgetTab.nothingSpent")} description={t("countries.budgetTab.nothingSpentHint")} />
        )}
      </div>
      {editing && <ExpenseSheet open onOpenChange={(o) => !o && setEditing(null)} expense={editing} />}
    </>
  );
}
