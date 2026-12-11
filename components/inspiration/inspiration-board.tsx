"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lightbulb, ListFilter, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { createBoard, deleteBoard, renameBoard } from "@/actions/inspiration";
import { firstUrl, INSPIRATION_SOURCES, INSPIRATION_STATUSES, SOURCE_LABEL, STATUS_LABEL, type InspirationSource, type InspirationStatus } from "@/lib/inspiration/model";
import { filterItems, NO_FILTERS, type BoardFilters, type BoardView, type CityOption, type InspirationItemView, type PlaceOption, type SuggestionView, type TripOption } from "@/lib/inspiration/view";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { AddInspirationDialog, type AddPrefill } from "./add-inspiration-dialog";
import { InspirationCard } from "./inspiration-card";
import { InspirationDetail } from "./inspiration-detail";
import { SaveToAtlas } from "./save-to-atlas";

type Props = {
  items: InspirationItemView[];
  suggestions: SuggestionView[];
  boards: BoardView[];
  trips: TripOption[];
  cities: CityOption[];
  places: PlaceOption[];
  aiReady: boolean;
  share: { url: string | null; title: string | null; text: string | null } | null;
  /** From links on city and trip pages: an item to open, or a trip or city to filter by. */
  initial?: { openId: string | null; trip: string | null; city: string | null };
};

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="px-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Option({ active, count, onClick, children, extra }: { active: boolean; count?: number; onClick: () => void; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="group flex items-center">
      <button type="button" onClick={onClick} aria-pressed={active} className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-[8px] px-2 py-1.5 text-start text-[13px] transition-colors", active ? "bg-ink text-bg" : "hover:bg-ink/5")}>
        <span className="min-w-0 flex-1 truncate">{children}</span>
        {count !== undefined ? <span className={cn("text-[11px]", active ? "text-bg/70" : "text-muted")}>{count}</span> : null}
      </button>
      {extra}
    </div>
  );
}

function Filters({ f, set, items, suggestions, boards, trips, cities, tags }: { f: BoardFilters; set: (p: Partial<BoardFilters>) => void; items: InspirationItemView[]; suggestions: SuggestionView[]; boards: BoardView[]; trips: TripOption[]; cities: CityOption[]; tags: string[] }) {
  const tx = useTranslations();
  const router = useRouter();
  const [, start] = useTransition();
  const live = items.filter((i) => i.status !== "archived");
  const count = (fn: (i: InspirationItemView) => boolean) => live.filter(fn).length;
  const usedTrips = trips.filter((t) => items.some((i) => i.tripId === t.id));
  const usedCities = cities.filter((c) => items.some((i) => i.cityId === c.id) || suggestions.some((s) => s.cityId === c.id && s.status !== "dismissed"));
  const pendingItems = new Set(suggestions.filter((s) => s.status === "pending").map((s) => s.itemId)).size;
  const confirm = useConfirm();
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const saveName = () => {
    const n = naming;
    setNaming(null);
    if (!n?.name.trim()) return;
    start(async () => {
      const res = n.id ? await renameBoard(n.id, n.name) : await createBoard(n.name);
      if (!res.ok) return void toast.error(res.error);
      if (!n.id && res.data) set({ board: (res.data as { id: string }).id });
      router.refresh();
    });
  };
  const nameInput = (
    <Input
      autoFocus
      value={naming?.name ?? ""}
      onChange={(e) => setNaming((cur) => (cur ? { ...cur, name: e.target.value } : cur))}
      onBlur={saveName}
      onKeyDown={(e) => {
        if (e.key === "Enter") saveName();
        if (e.key === "Escape") setNaming(null);
      }}
      placeholder={tx("inspiration.boardName")}
      aria-label={tx("inspiration.boardName")}
      className="h-8 text-[13px]"
      maxLength={80}
    />
  );
  const boardMenu = (b: BoardView) =>
    b.isDefault ? null : (
      <span className="flex opacity-0 transition-opacity group-hover:opacity-100 max-md:opacity-100">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={tx("inspiration.renameBoard", { name: b.name })}
          onClick={() => setNaming({ id: b.id, name: b.name })}
        >
          <Pencil />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={tx("inspiration.deleteBoardLabel", { name: b.name })}
          onClick={async () => {
            if (!(await confirm({ title: tx("inspiration.deleteBoardTitle", { name: b.name }), description: tx("inspiration.deleteBoardDescription"), confirmLabel: tx("inspiration.deleteBoard") }))) return;
            start(async () => {
              const res = await deleteBoard(b.id);
              if (!res.ok) toast.error(res.error);
              if (f.board === b.id) set({ board: null });
              router.refresh();
            });
          }}
        >
          <Trash2 />
        </Button>
      </span>
    );
  return (
    <div className="flex flex-col gap-4">
      <FilterGroup title={tx("inspiration.boards")}>
        <Option active={!f.board} count={live.length} onClick={() => set({ board: null })}>
          {tx("inspiration.allBoards")}
        </Option>
        {boards.map((b) =>
          naming?.id === b.id ? (
            <div key={b.id}>{nameInput}</div>
          ) : (
            <Option key={b.id} active={f.board === b.id} count={count((i) => i.boardId === b.id)} onClick={() => set({ board: b.id })} extra={boardMenu(b)}>
              {b.name}
            </Option>
          ),
        )}
        {naming && naming.id === null ? nameInput : null}
        <button type="button" onClick={() => setNaming({ id: null, name: "" })} className="flex items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-start text-[13px] text-muted hover:bg-ink/5 hover:text-ink">
          <Plus className="size-3.5" />
          {tx("inspiration.newBoard")}
        </button>
      </FilterGroup>
      <label className="flex items-center gap-2 px-2 text-[13px]">
        <Checkbox checked={f.pendingOnly} onCheckedChange={(v) => set({ pendingOnly: v === true })} />
        {tr.rich("inspiration.hasPlacesToReview", { count: pendingItems, muted: (c) => <span className="text-muted">{c}</span> })}
      </label>
      {usedTrips.length ? (
        <FilterGroup title={tx("inspiration.trips")}>
          {usedTrips.map((t) => (
            <Option key={t.id} active={f.trip === t.id} count={count((i) => i.tripId === t.id)} onClick={() => set({ trip: f.trip === t.id ? null : t.id })}>
              {t.title}
            </Option>
          ))}
        </FilterGroup>
      ) : null}
      {usedCities.length ? (
        <FilterGroup title={tx("inspiration.cities")}>
          {usedCities.map((c) => (
            <Option key={c.id} active={f.city === c.id} onClick={() => set({ city: f.city === c.id ? null : c.id })}>
              {c.name}
            </Option>
          ))}
        </FilterGroup>
      ) : null}
      <FilterGroup title={tx("inspiration.source")}>
        {INSPIRATION_SOURCES.filter((s) => items.some((i) => i.source === s)).map((s) => (
          <Option key={s} active={f.source === s} count={count((i) => i.source === s)} onClick={() => set({ source: f.source === s ? null : (s as InspirationSource) })}>
            {s === "other" ? tx("inspiration.notesAndScreenshots") : SOURCE_LABEL[s]}
          </Option>
        ))}
      </FilterGroup>
      <FilterGroup title={tx("inspiration.status")}>
        <Option active={f.status === "active"} onClick={() => set({ status: "active" })}>
          {tx("inspiration.allButArchived")}
        </Option>
        {INSPIRATION_STATUSES.map((s) => (
          <Option key={s} active={f.status === s} count={items.filter((i) => i.status === s).length} onClick={() => set({ status: s as InspirationStatus })}>
            {STATUS_LABEL[s]}
          </Option>
        ))}
      </FilterGroup>
      {tags.length ? (
        <FilterGroup title={tx("inspiration.tags")}>
          <div className="flex flex-wrap gap-1 px-2">
            {tags.map((t) => (
              <button key={t} type="button" onClick={() => set({ tag: f.tag === t ? null : t })} aria-pressed={f.tag === t} className={cn("rounded-full px-2 py-0.5 text-[12px]", f.tag === t ? "bg-ink text-bg" : "bg-ink/5 hover:bg-ink/10")}>
                #{t}
              </button>
            ))}
          </div>
        </FilterGroup>
      ) : null}
    </div>
  );
}

export function InspirationBoard({ items, suggestions, boards, trips, cities, places, aiReady, share, initial }: Props) {
  const tx = useTranslations();
  const router = useRouter();
  const [f, setF] = useState<BoardFilters>({ ...NO_FILTERS, trip: initial?.trip ?? null, city: initial?.city ?? null });
  const [adding, setAdding] = useState<AddPrefill | null>(share ? { url: share.url, text: share.text, title: share.title } : null);
  const [openId, setOpenId] = useState<string | null>(initial?.openId ?? null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const set = (p: Partial<BoardFilters>) => setF((cur) => ({ ...cur, ...p }));

  // A share or bookmarklet visit opens the sheet once; the address is cleaned so a reload doesn't open it again.
  useEffect(() => {
    if (share || initial?.openId) router.replace("/inspiration", { scroll: false });
  }, [share, initial?.openId, router]);

  // Paste anywhere on the page (outside a text field): a link or an image opens "Add inspiration" with it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (adding || openId || target?.closest("input, textarea, [contenteditable=true], [role=dialog]")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        return setAdding({ mode: "screenshot", file });
      }
      const text = e.clipboardData?.getData("text/plain")?.trim();
      if (text) {
        e.preventDefault();
        setAdding(firstUrl(text) ? { mode: "link", text } : { mode: "note", text });
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [adding, openId]);

  const shown = useMemo(() => filterItems(items, suggestions, f), [items, suggestions, f]);
  const bySuggestion = useMemo(() => {
    const m = new Map<string, SuggestionView[]>();
    for (const s of suggestions) m.set(s.itemId, [...(m.get(s.itemId) ?? []), s]);
    return m;
  }, [suggestions]);
  const tags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const open = items.find((i) => i.id === openId) ?? null;
  const active = JSON.stringify({ ...f, q: "" }) !== JSON.stringify({ ...NO_FILTERS, q: "" });
  const filters = <Filters f={f} set={set} items={items} suggestions={suggestions} boards={boards} trips={trips} cities={cities} tags={tags} />;

  return (
    <>
      <PageHeader
        title={tx("inspiration.title")}
        description={tx("inspiration.description")}
        actions={
          <>
            <SaveToAtlas />
            <Button onClick={() => setAdding({})}>
              <Plus />
              {tx("inspiration.add")}
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">{filters}</aside>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={tx("inspiration.searchPlaceholder")} className="ps-9" aria-label={tx("inspiration.searchLabel")} />
            </div>
            <Button variant="secondary" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
              <ListFilter />
              {tx("inspiration.filters")}
            </Button>
            {active ? (
              <Button variant="ghost" onClick={() => setF({ ...NO_FILTERS, q: f.q })}>
                <X />
                {tx("inspiration.clear")}
              </Button>
            ) : null}
          </div>
          {!items.length ? (
            <EmptyState
              icon={Lightbulb}
              title={tx("inspiration.emptyTitle")}
              description={tx("inspiration.emptyDescription")}
              action={
                <Button onClick={() => setAdding({})}>
                  <Plus />
                  {tx("inspiration.add")}
                </Button>
              }
            />
          ) : !shown.length ? (
            <EmptyState compact icon={Search} title={tx("inspiration.noMatchTitle")} description={tx("inspiration.noMatchDescription")} />
          ) : (
            <div className="columns-1 gap-4 sm:columns-2 2xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
              {shown.map((i) => (
                <InspirationCard key={i.id} item={i} suggestions={bySuggestion.get(i.id) ?? []} trip={trips.find((t) => t.id === i.tripId) ?? null} city={cities.find((c) => c.id === i.cityId) ?? null} onOpen={() => setOpenId(i.id)} />
              ))}
            </div>
          )}
        </div>
      </div>
      <ResponsiveSheet open={filtersOpen} onOpenChange={setFiltersOpen} title={tx("inspiration.filters")}>
        <div className="p-4">{filters}</div>
      </ResponsiveSheet>
      <AddInspirationDialog open={adding !== null} onOpenChange={(o) => !o && setAdding(null)} prefill={adding && !adding.tripId && f.trip ? { ...adding, tripId: f.trip, cityId: adding.cityId ?? f.city } : adding} trips={trips.filter((t) => !t.dream)} cities={cities} boards={boards} aiReady={aiReady} onSaved={(id) => setOpenId(id)} />
      {open ? <InspirationDetail item={open} suggestions={bySuggestion.get(open.id) ?? []} boards={boards} trips={trips} cities={cities} places={places} aiReady={aiReady} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}
