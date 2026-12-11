"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronsDownUp, ChevronsUpDown, CloudOff, EyeOff, Luggage, MoreHorizontal, PackageOpen, Plus, Printer, RotateCcw, Search, ShoppingCart, Smartphone, Trash2, Undo2, X } from "lucide-react";
import { resetPacking } from "@/actions/packing";
import { BEFORE_YOU_GO, isBeforeYouGo, itemState, orderCategories, packingStats } from "@/lib/packing";
import type { PackingPageData } from "@/lib/server/packing-data";
import type { PackingItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { useEmbedded } from "@/components/common/embedded";
import { PageTransition } from "@/components/common/motion";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { FilterChip, Progress, Segmented } from "@/components/ui/misc";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useWorkspace } from "@/components/shell/workspace";
import { usePackingUi } from "@/hooks/use-packing-ui";
import { AddBar } from "./add-bar";
import { AddBagButton, BagMenu, BagMeta } from "./bag-tools";
import { categoryIcon } from "./category-icon";
import { CategoryDialog, CategoryMenu, ReorderDialog } from "./category-tools";
import { DetailsDialog, MoveDialog } from "./item-dialogs";
import { PackingList, type ListGroup } from "./packing-list";
import { PackingMode } from "./packing-mode";
import { PackingNotifier } from "./packing-notifier";
import { ReturnView } from "./return-view";
import { ShareListButton } from "./share-list";
import { ShoppingList } from "./shopping-list";
import { PackingProvider, usePacking } from "./store";
import { SuggestionsPanel } from "./suggestions-panel";
import { SaveTemplateButton, TemplatesMenu } from "./templates";

export function PackingView({ data, initialView }: { data: PackingPageData; initialView?: "list" | "shopping" | "return" }) {
  return (
    <PackingProvider data={data}>
      <PackingPage initialView={initialView} />
    </PackingProvider>
  );
}

/** No trip to pack for yet. */
export function PackingEmpty() {
  const t = useTranslations();
  const ws = useWorkspace();
  return (
    <PageTransition>
      <PageHeader eyebrow={t("nav.groupPlan")} title={t("packing.title")} />
      <EmptyState icon={Luggage} title={t("packing.createTripFirst")} description={t("packing.createTripHint")} action={<Button onClick={() => ws.openQuickAdd("trip")}><Plus /> {t("common.newTrip")}</Button>} />
    </PageTransition>
  );
}

const matches = (i: PackingItem, q: string) => !q || i.label.toLowerCase().includes(q) || (i.note ?? "").toLowerCase().includes(q) || i.category.toLowerCase().includes(q);

/** Groups by category or by bag, after search and "Hide packed". */
export function useGroups(opts: { groupBy: "category" | "bag"; hidePacked: boolean; search: string; onRename?: (c: string) => void; onReorder?: () => void }) {
  const { data, items } = usePacking();
  const prefs = data.trip.prefs;
  const q = opts.search.trim().toLowerCase();
  const filtered = items.filter((i) => matches(i, q) && !(opts.hidePacked && itemState(i) === "packed"));
  const categories = orderCategories(prefs, items.map((i) => i.category));
  const filtering = Boolean(q) || opts.hidePacked;

  const groups: ListGroup[] = [];
  const byg = filtered.filter((i) => isBeforeYouGo(i.category));
  if (opts.groupBy === "bag" && data.bags) {
    if (byg.length) groups.push({ id: BEFORE_YOU_GO, title: BEFORE_YOU_GO, icon: categoryIcon(BEFORE_YOU_GO), items: byg, target: { category: BEFORE_YOU_GO }, tasks: true });
    const things = filtered.filter((i) => !isBeforeYouGo(i.category));
    const all = items.filter((i) => !isBeforeYouGo(i.category));
    for (const b of data.bags) {
      groups.push({
        id: b.id,
        title: b.name,
        icon: Luggage,
        items: things.filter((i) => i.bag_id === b.id),
        target: { bagId: b.id },
        meta: <BagMeta bag={b} items={all.filter((i) => i.bag_id === b.id)} />,
        menu: <BagMenu bag={b} />,
      });
    }
    const loose = things.filter((i) => !data.bags!.some((b) => b.id === i.bag_id));
    if (loose.length || !filtering) groups.push({ id: "none", title: tr("packing.list.notInBag"), icon: PackageOpen, items: loose, target: { bagId: null } });
  } else {
    for (const c of categories) {
      const list = filtered.filter((i) => i.category === c);
      const own = prefs.categories.some((x) => x.name === c);
      if (!list.length && (filtering || !own)) continue;
      groups.push({
        id: c,
        title: c,
        icon: categoryIcon(c, prefs),
        items: list,
        target: { category: c },
        tasks: isBeforeYouGo(c),
        menu: opts.onRename && opts.onReorder ? <CategoryMenu name={c} onRename={() => opts.onRename!(c)} onReorder={opts.onReorder} /> : undefined,
      });
    }
  }
  return { groups, categories };
}

function PackingPage({ initialView }: { initialView?: "list" | "shopping" | "return" }) {
  const tx = useTranslations();
  const { data, items, online, queued, run } = usePacking();
  const { trip } = data;
  const router = useRouter();
  const embedded = useEmbedded();
  const confirm = useConfirm();
  const small = useMediaQuery("(max-width: 639px)");
  const [ui, setUi] = usePackingUi(trip.id);
  const [details, setDetails] = useState<PackingItem | null>(null);
  const [moving, setMoving] = useState<PackingItem | null>(null);
  const [catDialog, setCatDialog] = useState<{ mode: "new" | "rename"; from?: string } | null>(null);
  const [reorder, setReorder] = useState(false);
  const [mode, setMode] = useState(false);
  // A link such as a reminder's "?view=shopping" opens that view once.
  useEffect(() => {
    if (initialView) setUi({ view: initialView });
  }, [initialView, setUi]);

  const stats = packingStats(items);
  const lastDay = Boolean(trip.end && data.today >= trip.end);
  const view = ui.view ?? (lastDay ? "return" : "list");
  const hidePacked = ui.hidePacked ?? small;
  const groupBy = ui.groupBy === "bag" && data.bags ? "bag" : "category";
  const { groups, categories } = useGroups({ groupBy, hidePacked, search: ui.search, onRename: (c) => setCatDialog({ mode: "rename", from: c }), onReorder: () => setReorder(true) });
  const collapsed = useMemo(() => new Set(ui.collapsed), [ui.collapsed]);
  const toBuy = items.filter((i) => itemState(i) === "to_buy").length;
  const percent = Math.round(stats.share * 100);

  // Each trip once; dream trips last, under their own heading.
  const tripOptions = useMemo(() => {
    const seen = new Set<string>();
    const unique = data.trips.filter((t) => !seen.has(t.id) && seen.add(t.id));
    return [...unique.filter((t) => !t.dream), ...unique.filter((t) => t.dream)].map((t) => ({ value: t.id, label: t.dream ? tx("documents.list.dreamTrip", { title: t.title }) : t.title }));
  }, [data.trips]);

  return (
    <PageTransition className="flex flex-col gap-6">
      <PackingNotifier />
      <PageHeader
        eyebrow={tx("nav.groupPlan")}
        title={tx("packing.title")}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{stats.total ? tx("packing.summary", { done: stats.packed, total: stats.total, trip: trip.title }) : tx("packing.checklistFor", { trip: trip.title })}</span>
            <ShareListButton variant="status" />
          </span>
        }
        actions={
          <>
            {data.trips.length > 1 && !embedded && (
              <Combobox value={trip.id} onChange={(id) => router.push(`/packing?trip=${id}`)} options={tripOptions} aria-label={tx("packing.trip")} placeholder={tx("packing.chooseTrip")} searchPlaceholder={tx("packing.findTrip")} emptyText={tx("packing.noTripFound")} className="w-56" />
            )}
            <TemplatesMenu />
          </>
        }
      />

      {(!online || queued > 0) && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          {online ? tx("packing.packingMode.syncing", { changes: tr("units.changes", { count: queued }) }) : queued ? tx("packing.offlineQueued", { count: queued }) : tx("packing.offlineBanner")}
        </div>
      )}
      {!data.ready && (
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          {tx("packing.migrationNote")}
        </p>
      )}

      <AddBar categories={categories} />
      <SuggestionsPanel open={ui.suggestions} onOpenChange={(o) => setUi({ suggestions: o })} />

      {!items.length ? (
        <EmptyState icon={Luggage} title={tx("packing.emptyTitle")} description={tx("packing.emptyDescription")} action={<TemplatesMenu compact />} />
      ) : (
        <>
          <div className={cn("card flex flex-col gap-3 p-5 sm:flex-row sm:items-center", small && "sticky top-2 z-20 shadow-lg")}>
            <div className="flex-1">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="font-display text-2xl font-semibold">
                  {tx.rich("packing.percentPacked", { percent, strong: (c) => <span className="num">{c}</span> })}
                </span>
                <span className="num text-sm text-muted">
                  {stats.packed}/{stats.total}
                </span>
              </div>
              <Progress value={stats.share * 100} color="var(--visited)" />
              <p className="num mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                <span>{tx("packing.packingView.buy", { toBuy: stats.toBuy })}</span>
                <span>{tx("packing.packingView.ready", { ready: stats.ready })}</span>
                <span>{tx("packing.packingView.packed", { packed: stats.packed })}</span>
                {stats.beforeYouGo.total > 0 && (
                  <span>
                    {tx("packing.packingView.beforeYouGoDone", { label: BEFORE_YOU_GO, done: stats.beforeYouGo.done, total: stats.beforeYouGo.total })}
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setMode(true)}>
                <Smartphone /> {tx("packing.toolbar.packingMode")}
              </Button>
              <SaveTemplateButton />
              <Button variant="secondary" size="sm" asChild>
                <Link href={`/packing/print?trip=${trip.id}${view === "shopping" ? "&list=shopping" : ""}`}>
                  <Printer /> {tx("packing.toolbar.print")}
                </Link>
              </Button>
              <ShareListButton />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={tx("packing.toolbar.more")}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={() => run(() => resetPacking(trip.id, "unpack"), tx("packing.unpacked"))}>
                    <RotateCcw /> {tx("packing.unpackAll")}
                  </DropdownMenuItem>
                  {data.ready && (
                    <DropdownMenuItem onSelect={() => run(() => resetPacking(trip.id, "unpack_return"), tx("packing.toasts.returnCleared"))}>
                      <Undo2 /> {tx("packing.toolbar.clearReturnTicks")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={async () => (await confirm({ title: tx("packing.clearListTitle"), confirmLabel: tx("packing.clearList") })) && run(() => resetPacking(trip.id, "clear"), tx("packing.listCleared"))}>
                    <Trash2 /> {tx("packing.clearList")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {lastDay && view !== "return" && (
            <button type="button" onClick={() => setUi({ view: "return" })} className="rounded-xl bg-wishlist-soft px-3 py-2 text-start text-sm hover:bg-wishlist/20">
              {tx.rich("packing.returnHint", { view: (c) => <span className="font-medium text-accent">{c}</span> })}
            </button>
          )}

          <Segmented
            value={view}
            onChange={(v) => setUi({ view: v })}
            options={[
              { value: "list", label: tx("packing.views.list"), icon: <Luggage /> },
              { value: "shopping", label: toBuy ? tx("packing.views.shoppingCount", { count: toBuy }) : tx("packing.views.shopping"), icon: <ShoppingCart /> },
              { value: "return", label: tx("packing.views.return"), icon: <Undo2 /> },
            ]}
            className="self-start"
          />

          {view === "shopping" ? (
            <ShoppingList />
          ) : view === "return" ? (
            <ReturnView />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-48 flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                  <Input value={ui.search} onChange={(e) => setUi({ search: e.target.value })} placeholder={tx("packing.toolbar.search")} aria-label={tx("packing.toolbar.search")} className="ps-9" />
                  {ui.search && (
                    <button type="button" className="absolute top-1/2 end-2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted hover:text-ink" onClick={() => setUi({ search: "" })} aria-label={tx("packing.toolbar.clearSearch")}>
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <FilterChip active={hidePacked} onClick={() => setUi({ hidePacked: !hidePacked })}>
                  <EyeOff /> {tx("packing.toolbar.hidePacked")}
                </FilterChip>
                {data.bags && (
                  <Segmented
                    size="sm"
                    value={groupBy}
                    onChange={(v) => setUi({ groupBy: v })}
                    options={[
                      { value: "category", label: tx("packing.toolbar.byCategory") },
                      { value: "bag", label: tx("packing.toolbar.byBag") },
                    ]}
                  />
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setUi({ collapsed: collapsed.size ? [] : groups.map((g) => g.id) })}
                  aria-label={collapsed.size ? tx("packing.toolbar.expandAll") : tx("packing.toolbar.collapseAll")}
                >
                  {collapsed.size ? <ChevronsUpDown /> : <ChevronsDownUp />}
                  <span className="max-sm:sr-only">{collapsed.size ? tx("packing.toolbar.expandAll") : tx("packing.toolbar.collapseAll")}</span>
                </Button>
                <span className="ms-auto" />
                {groupBy === "bag" ? (
                  <AddBagButton />
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setCatDialog({ mode: "new" })} disabled={!data.ready}>
                    <Plus /> {tx("packing.toolbar.newCategory")}
                  </Button>
                )}
              </div>
              {groups.length ? (
                <PackingList
                  groups={groups}
                  collapsed={collapsed}
                  onToggle={(id) => setUi((u) => ({ collapsed: u.collapsed.includes(id) ? u.collapsed.filter((c) => c !== id) : [...u.collapsed, id] }))}
                  showBag={groupBy === "category"}
                  showWeight={groupBy === "bag"}
                  onDetails={setDetails}
                  onMove={setMoving}
                  big={small}
                  columns={!small}
                />
              ) : (
                <p className="py-8 text-center text-sm text-muted">{hidePacked && !ui.search ? tx("packing.packingView.everythingPacked") : tx("collections.detail.nothingMatches")}</p>
              )}
            </>
          )}
        </>
      )}

      {details && <DetailsDialog key={details.id} item={details} categories={categories} onClose={() => setDetails(null)} />}
      {moving && <MoveDialog key={moving.id} item={moving} categories={categories} onClose={() => setMoving(null)} />}
      {catDialog && <CategoryDialog mode={catDialog.mode} from={catDialog.from} onClose={() => setCatDialog(null)} />}
      {reorder && <ReorderDialog categories={categories} onClose={() => setReorder(false)} />}
      {mode && <PackingMode onClose={() => setMode(false)} onDetails={setDetails} onMove={setMoving} />}
    </PageTransition>
  );
}
