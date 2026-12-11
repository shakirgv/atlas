"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Banknote, CircleCheck, Download, FileArchive, Flag, Loader2, MoreHorizontal, Paperclip, Pencil, Plane, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { deleteExpense, updateExpense } from "@/actions/expenses";
import { receiptDownloadUrls } from "@/actions/photos";
import { isPlanned, SCOPE_NAMES, scopeOf, TRANSIT, TRIP_WIDE, varianceOf, type ScopeContext, type ScopeKey } from "@/lib/budget";
import { buildReceiptsZip, isMissingReceipt, receiptFileName, uniqueNames } from "@/lib/receipts";
import { ReceiptCell, ReceiptsDialog } from "./receipts";
import { EXPENSE_CATEGORIES, type Booking, type Expense, type ExpenseCategory, type PhotoView } from "@/lib/types";
import { EXPENSE_CATEGORY_META, formatMoney, round2 } from "@/lib/money";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { fmtDate } from "@/lib/dates";

import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Segmented } from "@/components/ui/misc";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Tooltip } from "@/components/ui/tooltip";
import { DatePicker, DateRangeField } from "@/components/forms/date-picker";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { ScopeFilter, type ScopeOption } from "./scope-filter";

type SortKey = "date" | "title" | "category" | "amount_base";
type Opt = { id: string; name: string; flag?: string; country_code?: string };
type Kind = "all" | "planned" | "actual";

/** The form values of an expense, with one field changed: what an inline edit sends. */
export function expenseInput(e: Expense, patch: Partial<Expense> = {}) {
  const r = { ...e, ...patch };
  return {
    trip_id: r.trip_id,
    trip_country_id: r.trip_country_id,
    city_id: r.city_id,
    date: r.date,
    title: r.title,
    category: r.category as ExpenseCategory,
    kind: r.kind as "planned" | "actual",
    amount: Number(r.amount),
    currency: r.currency,
    fx_rate: Number(r.fx_rate),
    notes: r.notes,
    payment_method: r.payment_method as "card" | "cash" | "other",
    wallet_id: r.wallet_id,
    scope: (r.scope as "country" | "transit" | "trip" | null | undefined) ?? null,
    per_day_rate: r.per_day_rate ?? null,
    per_day_days: r.per_day_days ?? null,
    card_label: r.card_label ?? null,
  };
}

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

type Sort = { key: SortKey; dir: 1 | -1 };

function Th({ k, sort, onSort, children, className }: { k: SortKey; sort: Sort; onSort: (k: SortKey) => void; children: React.ReactNode; className?: string }) {
  return (
    <th className={cn("px-3 py-3 font-medium", className)} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-ink">
        {children}
        {sort.key === k ? sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
      </button>
    </th>
  );
}

/** "+AZN 22" in red when the payment came out above its estimate, green below. */
export function VarianceChip({ value, currency }: { value: number | null; currency: string }) {
  const t = useTranslations();
  if (value === null || Math.abs(value) < 0.005) return null;
  return (
    <span className={cn("num rounded-full px-1.5 py-0.5 text-[11px] font-medium", value > 0 ? "bg-danger-soft text-danger" : "bg-visited-soft text-ink")} title={value > 0 ? t("budget.markPaid.aboveEstimate") : t("budget.markPaid.belowEstimate")}>
      {value > 0 ? "+" : "−"}
      {formatMoney(Math.abs(value), currency)}
    </span>
  );
}

const PAGE = 50;

export function ExpenseTable({
  expenses,
  countries,
  cities = [],
  base,
  receipts = {},
  userId,
  onEdit,
  onMarkPaid,
  scopeCtx = { places: [] },
  bookings = [],
}: {
  expenses: Expense[];
  countries: Opt[];
  cities?: Opt[];
  base: string;
  receipts?: Record<string, PhotoView[]>;
  userId: string;
  onEdit: (e: Expense) => void;
  onMarkPaid?: (e: Expense) => void;
  scopeCtx?: ScopeContext;
  bookings?: Booking[];
}) {
  const t = useTranslations();
  const confirm = useConfirm();
  const [, start] = useTransition();
  const [sort, setSort] = useState<Sort>({ key: "date", dir: -1 });
  const onSort = (k: SortKey) => setSort((s) => ({ key: k, dir: s.key === k ? ((s.dir * -1) as 1 | -1) : k === "date" || k === "amount_base" ? -1 : 1 }));
  const [q, setQ] = useState("");
  const [scopes, setScopes] = useState<Set<ScopeKey>>(new Set());
  const [category, setCategory] = useState("all");
  const [kind, setKind] = useState<Kind>("all");
  const [range, setRange] = useState({ start: "", end: "" });
  const [receiptFilter, setReceiptFilter] = useState("all");
  const [over, setOver] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);
  const [openBooking, setOpenBooking] = useState<Booking | null>(null);
  const [zipping, setZipping] = useState<{ done: number; total: number } | null>(null);
  const [editing, setEditing] = useState<{ id: string; field: "title" | "amount" | "date" } | null>(null);
  const [draft, setDraft] = useState("");
  // Long lists show a page at a time: the page itself scrolls, no box inside it does.
  const [limit, setLimit] = useState(PAGE);

  const scopeKey = useMemo(() => new Map(expenses.map((e) => [e.id, scopeOf(e, scopeCtx)])), [expenses, scopeCtx]);
  const scopeOptions: ScopeOption[] = useMemo(() => [{ key: TRANSIT, name: SCOPE_NAMES.transit, flag: "" }, { key: TRIP_WIDE, name: SCOPE_NAMES.trip, flag: "" }, ...countries.map((c) => ({ key: c.id, name: c.name, flag: c.flag ?? "", countryCode: c.country_code }))], [countries]);

  const rows = useMemo(() => {
    const list = expenses.filter(
      (e) =>
        (!scopes.size || scopes.has(scopeKey.get(e.id)!)) &&
        (category === "all" || e.category === category) &&
        (kind === "all" || (kind === "planned" ? isPlanned(e) : e.kind === "actual")) &&
        (!range.start || e.date >= range.start) &&
        (!range.end || e.date <= range.end) &&
        (receiptFilter === "all" || (receiptFilter === "has" ? Boolean(receipts[e.id]?.length) : isMissingReceipt(e, receipts[e.id]?.length ?? 0, Number(over.replace(",", ".")) || null))) &&
        (!q || `${e.title ?? ""} ${e.notes ?? ""}`.toLowerCase().includes(q.toLowerCase())),
    );
    return [...list].sort((a, b) => {
      const av = sort.key === "amount_base" ? Number(a.amount_base) : (a[sort.key] ?? "");
      const bv = sort.key === "amount_base" ? Number(b.amount_base) : (b[sort.key] ?? "");
      return (typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv))) * sort.dir;
    });
  }, [expenses, scopes, scopeKey, category, kind, range, q, sort, receiptFilter, over, receipts]);
  const total = rows.reduce((s, e) => s + (e.cancelled_at ? 0 : Number(e.amount_base)), 0);
  const foreign = rows.some((e) => e.currency !== base);

  const save = (e: Expense, patch: Partial<Expense>) =>
    start(async () => {
      const res = await updateExpense(e.id, expenseInput(e, patch));
      if (!res.ok) toast.error(res.error);
    });

  const commitDraft = (e: Expense) => {
    if (!editing) return;
    const f = editing.field;
    setEditing(null);
    if (f === "title" && draft !== (e.title ?? "")) save(e, { title: draft });
    if (f === "amount") {
      const n = Number(draft.replace(",", "."));
      if (Number.isFinite(n) && n > 0 && n !== Number(e.amount)) save(e, { amount: round2(n), per_day_rate: null, per_day_days: null });
    }
    if (f === "date" && /^\d{4}-\d{2}-\d{2}$/.test(draft) && draft !== e.date) save(e, { date: draft });
  };

  const scopeName = (e: Expense) => {
    const k = scopeKey.get(e.id);
    if (k === TRANSIT || k === TRIP_WIDE) return SCOPE_NAMES[k];
    return countries.find((c) => c.id === k)?.name ?? "";
  };

  const exportCsv = () => {
    const head = ["date", "note", "category", "kind", "amount", "currency", "fx_rate", `amount_${base}`, "scope", "city", "payment", "per_day_rate", "estimate", "booking", "has_receipt"];
    const lines = [head.join(",")].concat(
      rows.map((e) =>
        [e.date, e.title, e.category, e.cancelled_at ? "cancelled" : e.kind, e.amount, e.currency, e.fx_rate, e.amount_base, scopeName(e), cities.find((c) => c.id === e.city_id)?.name ?? "", e.payment_method, e.per_day_rate ?? "", e.estimate_amount_base ?? "", bookings.find((b) => b.id === e.booking_id)?.title ?? "", receipts[e.id]?.length ? "yes" : "no"]
          .map(csvCell)
          .join(","),
      ),
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const placeOf = (e: Expense) => cities.find((c) => c.id === e.city_id)?.name ?? countries.find((c) => c.id === e.trip_country_id)?.name ?? null;
  const zipRows = rows.filter((e) => receipts[e.id]?.length);

  const downloadZip = async () => {
    const list = zipRows.flatMap((e) => receipts[e.id]!.map((r) => ({ id: r.id, name: receiptFileName(e, placeOf(e)) })));
    const names = uniqueNames(list.map((x) => x.name));
    setZipping({ done: 0, total: list.length });
    try {
      const res = await receiptDownloadUrls(list.map((x) => x.id));
      if (!res.ok) throw new Error(res.error);
      const { zip, failed } = await buildReceiptsZip(
        list.map((x, i) => ({ id: x.id, name: names[i]! })),
        async (id) => {
          const url = res.data[id];
          if (!url) throw new Error(t("budget.table.noLink"));
          const r = await fetch(url);
          if (!r.ok) throw new Error(String(r.status));
          return r.arrayBuffer();
        },
        (done, total) => setZipping({ done, total }),
      );
      if (failed.length === list.length) throw new Error(t("budget.table.downloadFailed"));
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipts-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      if (failed.length) toast.warning(tr("budget.table.receiptsNotZipped", { count: failed.length }));
      else toast.success(tr("budget.table.savedReceipts", { count: list.length }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("budget.table.zipFailed"));
    } finally {
      setZipping(null);
    }
  };
  const managed = managing ? expenses.find((e) => e.id === managing) : null;

  const chips = [
    ...[...scopes].map((k) => ({ key: `s:${k}`, label: scopeOptions.find((o) => o.key === k)?.name ?? k, clear: () => setScopes(new Set([...scopes].filter((x) => x !== k))) })),
    ...(category !== "all" ? [{ key: "cat", label: EXPENSE_CATEGORY_META[category as ExpenseCategory].label, clear: () => setCategory("all") }] : []),
    ...(kind !== "all" ? [{ key: "kind", label: kind === "planned" ? t("budget.planned") : t("budget.spent"), clear: () => setKind("all") }] : []),
    ...(range.start ? [{ key: "dates", label: range.end ? `${fmtDate(range.start)} – ${fmtDate(range.end)}` : t("budget.toolbar.from", { date: fmtDate(range.start) }), clear: () => setRange({ start: "", end: "" }) }] : []),
    ...(receiptFilter !== "all" ? [{ key: "receipt", label: receiptFilter === "has" ? t("budget.table.hasReceipt") : over ? t("budget.toolbar.missingOver", { currency: base, amount: over }) : t("budget.table.missingReceipt"), clear: () => (setReceiptFilter("all"), setOver("")) }] : []),
  ];
  const clearAll = () => {
    setScopes(new Set());
    setCategory("all");
    setKind("all");
    setRange({ start: "", end: "" });
    setReceiptFilter("all");
    setOver("");
  };

  const filters = (inSheet: boolean) => (
    <>
      <ScopeFilter options={scopeOptions} value={scopes} onChange={setScopes} className={inSheet ? "w-full" : "w-40 shrink-0"} />
      <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("common.category")} className={inSheet ? "w-full" : "w-40 shrink-0"}>
        <option value="all">{t("budget.toolbar.allCategories")}</option>
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {EXPENSE_CATEGORY_META[c].label}
          </option>
        ))}
      </NativeSelect>
      <Segmented
        size={inSheet ? "md" : "sm"}
        value={kind}
        onChange={setKind}
        className={inSheet ? "w-full [&>button]:flex-1 [&>button]:justify-center" : "shrink-0 self-center"}
        options={[
          { value: "planned", label: t("budget.planned") },
          { value: "actual", label: t("budget.spent") },
          { value: "all", label: t("budget.categoryView.both") },
        ]}
      />
      <DateRangeField value={range} onChange={setRange} className={inSheet ? "w-full" : "w-48 shrink-0"} />
      <NativeSelect value={receiptFilter} onChange={(e) => setReceiptFilter(e.target.value)} aria-label={t("budget.table.receipts")} className={inSheet ? "w-full" : "w-36 shrink-0"}>
        <option value="all">{t("budget.table.anyReceipt")}</option>
        <option value="has">{t("budget.table.hasReceipt")}</option>
        <option value="missing">{t("budget.table.missingReceipt")}</option>
      </NativeSelect>
      {receiptFilter === "missing" && <Input inputMode="decimal" value={over} onChange={(e) => setOver(e.target.value)} placeholder={t("budget.table.over", { currency: base })} aria-label={t("budget.table.onlyAbove", { currency: base })} className={inSheet ? "w-full" : "w-24 shrink-0"} />}
    </>
  );

  return (
    <section className="card overflow-hidden" aria-label={t("budget.table.title")}>
      <div className="flex flex-col gap-2 border-b border-border p-4">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("budget.table.search")} className="pl-9" aria-label={t("budget.table.search")} />
          </div>
          <div className="hidden items-center gap-2 xl:flex">{filters(false)}</div>
          <Button variant="secondary" className="xl:hidden" onClick={() => setFiltersOpen(true)} aria-label={chips.length ? tr("budget.toolbar.filtersCount", { count: chips.length }) : tr("budget.toolbar.filters")}>
            <SlidersHorizontal /> {t("budget.toolbar.filters")}{chips.length ? ` · ${chips.length}` : ""}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid size-10 shrink-0 place-items-center rounded-xl border border-border text-muted hover:bg-ink/5" aria-label={t("budget.toolbar.export")}>
              {zipping ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={exportCsv} disabled={!rows.length}>
                <Download /> {t("budget.toolbar.csv")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void downloadZip()} disabled={!zipRows.length || Boolean(zipping)}>
                <FileArchive /> {zipping ? t("budget.toolbar.receiptsProgress", { done: zipping.done, total: zipping.total }) : t("budget.table.receiptsZip")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {chips.length > 0 && (
          <ul className="flex flex-wrap items-center gap-1.5" aria-label={t("budget.toolbar.activeFilters")}>
            {chips.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={c.clear} className="inline-flex min-h-7 items-center gap-1 rounded-full bg-surface-2 py-0.5 pl-2.5 pr-1.5 text-xs ring-1 ring-border hover:ring-ink/30" aria-label={t("budget.toolbar.removeFilter", { label: c.label })}>
                  {c.label} <X className="size-3 text-muted" />
                </button>
              </li>
            ))}
            {chips.length > 1 && (
              <li>
                <button type="button" onClick={clearAll} className="px-1.5 text-xs font-medium text-accent">
                  {t("budget.toolbar.clearAll")}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <ResponsiveSheet open={filtersOpen} onOpenChange={setFiltersOpen} title={t("budget.toolbar.filters")}>
        <div className="flex flex-col gap-3 p-5 pt-8">
          <h2 className="text-lg font-semibold">{t("budget.toolbar.filters")}</h2>
          {filters(true)}
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={clearAll}>
              {t("budget.toolbar.clearAll")}
            </Button>
            <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
              {t("common.show")} {tr("units.expenses", { count: rows.length })}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
      {rows.length ? (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-border bg-surface-2 text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <Th k="date" sort={sort} onSort={onSort}>{t("budget.expenseForm.date")}</Th>
                <Th k="title" sort={sort} onSort={onSort}>{t("budget.table.expense")}</Th>
                <Th k="category" sort={sort} onSort={onSort}>{t("common.category")}</Th>
                <th className="px-3 py-3 font-medium">{t("budget.table.kind")}</th>
                {foreign && <th className="px-3 py-3 text-right font-medium">{t("budget.toolbar.amount")}</th>}
                <Th k="amount_base" sort={sort} onSort={onSort} className="text-right">
                  {base}
                </Th>
                <th className="px-1 py-3 font-medium">
                  <Paperclip className="size-3.5" />
                  <span className="sr-only">{t("budget.table.receipts")}</span>
                </th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.slice(0, limit).map((e) => {
                const cat = e.category as ExpenseCategory;
                const Icon = EXPENSE_CATEGORY_ICON[cat] ?? EXPENSE_CATEGORY_ICON.other;
                const where = [scopeName(e), cities.find((c) => c.id === e.city_id)?.name].filter(Boolean).join(" · ");
                const isEditing = (f: string) => editing?.id === e.id && editing.field === f;
                const booking = e.booking_id ? bookings.find((b) => b.id === e.booking_id) : null;
                const cancelled = Boolean(e.cancelled_at);
                const perDay = e.per_day_rate != null ? Number(e.per_day_rate) : null;
                const days = perDay ? Math.round(Number(e.amount) / perDay) : null;
                return (
                  <tr key={e.id} className={cn("group hover:bg-ink/[0.02]", cancelled && "text-muted")}>
                    <td className="num whitespace-nowrap px-3 py-2 text-muted">
                      <DatePicker
                        value={e.date}
                        onChange={(d) => d && d !== e.date && save(e, { date: d })}
                        pattern=""
                        aria-label={t("budget.table.editDate")}
                        className="num h-8 w-auto border-transparent bg-transparent px-1.5 text-muted shadow-none hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5 [&>svg]:hidden"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {isEditing("title") ? (
                        <Input autoFocus value={draft} onChange={(ev) => setDraft(ev.target.value)} onBlur={() => commitDraft(e)} onKeyDown={(ev) => ev.key === "Enter" && commitDraft(e)} className="h-8" />
                      ) : (
                        <div className="flex items-start gap-1.5">
                          <button type="button" onClick={() => (setEditing({ id: e.id, field: "title" }), setDraft(e.title ?? ""))} className="flex min-w-0 flex-col text-left" aria-label={t("budget.expenseTable.editNote")}>
                            <span className={cn("flex items-center gap-1.5 font-medium", cancelled && "line-through")}>
                              <span className="line-clamp-1 whitespace-pre-line">{e.title || EXPENSE_CATEGORY_META[cat]?.label}</span>
                              {e.payment_method === "cash" && (
                                <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-normal text-muted">
                                  <Banknote className="size-3" /> {t("budget.cash")}
                                </span>
                              )}
                            </span>
                            {where && <span className="text-xs text-muted">{where}</span>}
                            {perDay !== null && days && (
                              <span className="num text-xs text-muted">
                                {formatMoney(perDay, e.currency)} × {tr("units.days", { count: days })} = {formatMoney(Number(e.amount), e.currency)}
                              </span>
                            )}
                            {e.review_note && (
                              <span className="inline-flex items-center gap-1 text-xs text-[#b57a14] dark:text-planned">
                                <Flag className="size-3" /> {e.review_note}
                              </span>
                            )}
                          </button>
                          {booking && (
                            <Tooltip content={t("budget.booking.label", { title: booking.title })}>
                              <button type="button" onClick={() => setOpenBooking(booking)} className="grid size-6 shrink-0 place-items-center rounded-md text-accent hover:bg-accent-soft" aria-label={t("budget.booking.open", { title: booking.title })}>
                                <Plane className="size-3.5" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button type="button" aria-label={t("budget.table.changeCategory")} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium" style={{ background: `${EXPENSE_CATEGORY_META[cat]?.color}1f` }}>
                            <Icon className="size-3.5" style={{ color: EXPENSE_CATEGORY_META[cat]?.color }} />
                            {EXPENSE_CATEGORY_META[cat]?.label}
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="scrollbar-soft max-h-80 overflow-y-auto">
                          <DropdownMenuRadioGroup value={e.category} onValueChange={(v) => v !== e.category && save(e, { category: v })}>
                            {EXPENSE_CATEGORIES.map((x) => {
                              const XIcon = EXPENSE_CATEGORY_ICON[x] ?? EXPENSE_CATEGORY_ICON.other;
                              return (
                                <DropdownMenuRadioItem key={x} value={x}>
                                  <XIcon className="size-4" style={{ color: EXPENSE_CATEGORY_META[x].color }} />
                                  {EXPENSE_CATEGORY_META[x].label}
                                </DropdownMenuRadioItem>
                              );
                            })}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                    <td className="px-3 py-2">
                      {cancelled ? (
                        <span className="rounded-full bg-surface-2 px-2 py-1 text-xs font-medium">{t("budget.toolbar.cancelled")}</span>
                      ) : e.kind === "actual" ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="rounded-full bg-visited-soft px-2 py-1 text-xs font-medium text-ink">{t("budget.spent")}</span>
                          <VarianceChip value={varianceOf(e)} currency={base} />
                        </span>
                      ) : onMarkPaid ? (
                        <button type="button" onClick={() => onMarkPaid(e)} className="group/paid inline-flex items-center gap-1 rounded-full bg-planned-soft px-2 py-1 text-xs font-medium text-ink hover:ring-1 hover:ring-planned" aria-label={t("budget.markPaid.markNamed", { title: e.title || t("budget.markPaid.thisEstimate") })}>
                          {t("budget.planned")} <CircleCheck className="size-3 opacity-50 group-hover/paid:opacity-100" />
                        </button>
                      ) : (
                        <span className="rounded-full bg-planned-soft px-2 py-1 text-xs font-medium text-ink">{t("budget.planned")}</span>
                      )}
                    </td>
                    {foreign && (
                      <td className="num whitespace-nowrap px-3 py-2 text-right">
                        {isEditing("amount") ? (
                          <Input autoFocus inputMode="decimal" value={draft} onChange={(ev) => setDraft(ev.target.value)} onBlur={() => commitDraft(e)} onKeyDown={(ev) => ev.key === "Enter" && commitDraft(e)} className="ml-auto h-8 w-28 text-right" />
                        ) : e.currency === base ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <button type="button" onClick={() => (setEditing({ id: e.id, field: "amount" }), setDraft(String(e.amount)))} className="hover:text-accent" aria-label={t("budget.table.editAmount")}>
                            {formatMoney(Number(e.amount), e.currency)}
                          </button>
                        )}
                      </td>
                    )}
                    <td className={cn("num whitespace-nowrap px-3 py-2 text-right font-medium", cancelled && "line-through")}>
                      {e.currency === base ? (
                        foreign ? (
                          formatMoney(Number(e.amount_base), base)
                        ) : isEditing("amount") ? (
                          <Input autoFocus inputMode="decimal" value={draft} onChange={(ev) => setDraft(ev.target.value)} onBlur={() => commitDraft(e)} onKeyDown={(ev) => ev.key === "Enter" && commitDraft(e)} className="ml-auto h-8 w-28 text-right" />
                        ) : (
                          <button type="button" onClick={() => (setEditing({ id: e.id, field: "amount" }), setDraft(String(e.amount)))} className="hover:text-accent" aria-label={t("budget.table.editAmount")}>
                            {formatMoney(Number(e.amount_base), base)}
                          </button>
                        )
                      ) : (
                        <Tooltip content={t("budget.toolbar.rateTooltip", { currency: e.currency, rate: Number(e.fx_rate).toFixed(Number(e.fx_rate) < 0.01 ? 6 : 4), base, date: fmtDate(e.created_at ?? e.date) })}>
                          <span tabIndex={0} className="cursor-help underline decoration-dotted decoration-muted underline-offset-4">
                            {formatMoney(Number(e.amount_base), base)}
                          </span>
                        </Tooltip>
                      )}
                    </td>
                    <td className="px-1 py-2">
                      <ReceiptCell receipts={receipts[e.id] ?? []} onManage={() => setManaging(e.id)} />
                    </td>
                    <td className="px-2 py-2">
                      <DropdownMenu>
                        <DropdownMenuTrigger className="grid size-8 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("budget.table.actions")}>
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          {onMarkPaid && e.kind === "planned" && !cancelled && (
                            <DropdownMenuItem onSelect={() => onMarkPaid(e)}>
                              <CircleCheck /> {t("budget.markPaid.title")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => onEdit(e)}>
                            <Pencil /> {t("budget.table.editAll")}
                          </DropdownMenuItem>
                          {booking && (
                            <DropdownMenuItem onSelect={() => setOpenBooking(booking)}>
                              <Plane /> {t("countries.editDialog.openBooking")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => setManaging(e.id)}>
                            <Paperclip /> {t("budget.table.receipts")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            destructive
                            onSelect={async () => {
                              if (!(await confirm({ title: t("budget.table.deleteTitle"), confirmLabel: t("budget.table.deleteAction") }))) return;
                              start(async () => {
                                const res = await deleteExpense(e.id);
                                if (!res.ok) toast.error(res.error);
                                else toast.success(t("budget.table.deleted"));
                              });
                            }}
                          >
                            <Trash2 /> {t("budget.quickSpend.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-border bg-surface-2">
              <tr>
                <td colSpan={foreign ? 5 : 4} className="px-3 py-3 text-sm text-muted">
                  {tr("units.expenses", { count: rows.length })}
                </td>
                <td className="num px-3 py-3 text-right font-semibold">{formatMoney(total, base)}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
          {rows.length > limit && (
            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-border px-3 py-3 text-sm">
              <span className="text-muted">
                {t("budget.table.showing", { shown: limit, total: rows.length })}
              </span>
              <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                {tr("common.showMoreCount", { count: Math.min(PAGE, rows.length - limit) })}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setLimit(rows.length)}>
                {t("budget.table.showAll")}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <p className="px-4 py-12 text-center text-sm text-muted">{t("budget.table.noMatch")}</p>
      )}
      {managed && <ReceiptsDialog expense={managed} receipts={receipts[managed.id] ?? []} userId={userId} onOpenChange={(o) => !o && setManaging(null)} />}
      {openBooking && <BookingDialog open onOpenChange={(o) => !o && setOpenBooking(null)} booking={openBooking} />}
    </section>
  );
}
