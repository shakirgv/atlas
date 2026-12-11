"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { compareText } from "@/lib/format";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Building2, CalendarPlus, Castle, Check, DatabaseZap, Flag, Globe2, Landmark, List, Map as MapIcon, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { answerSuggestion, deleteCollection, removeCustomItem, reorderCollections, reorderCustomItems, saveBuiltinItem, saveCustomItem } from "@/actions/collections";
import { filterStates, progressOf, type BuiltinCollection, type HeritageType, type ItemState, type ItemStatus, type Progress, type Suggestion } from "@/lib/collections";
import type { CollectionsData, CustomCollectionView, CustomItemView } from "@/lib/server/collections";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/common/emoji";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, NativeSelect } from "@/components/ui/input";
import { Progress as Bar, Segmented } from "@/components/ui/misc";
import { ContinentsCard } from "./stats-cards";
import { FlagCollection } from "./stats-collection";
import { CollectionMap, type MapItem } from "./collection-map";
import { AddItemDialog, AddToTripDialog, CollectionDialog, ItemDialog, STATUS_COLOR, STATUS_LABEL } from "./collection-dialogs";

const BUILTIN_META: Record<BuiltinCollection, { title: string; icon: typeof Landmark; blurb: string }> = {
  unesco: { get title() { return tr("collections.builtin.unesco.title"); }, icon: Landmark, get blurb() { return tr("collections.builtin.unesco.blurb"); } },
  capitals: { get title() { return tr("collections.builtin.capitals.title"); }, icon: Building2, get blurb() { return tr("collections.builtin.capitals.blurb"); } },
  wonders: { get title() { return tr("collections.builtin.wonders.title"); }, icon: Castle, get blurb() { return tr("collections.builtin.wonders.blurb"); } },
};

const TYPE_LABEL: Record<HeritageType, string> = {
  get cultural() { return tr("collections.types.cultural"); },
  get natural() { return tr("collections.types.natural"); },
  get mixed() { return tr("collections.types.mixed"); },
};

const EVIDENCE_LABEL = {
  get place() { return tr("collections.review.kindPlace"); },
  get memory() { return tr("collections.review.kindMemory"); },
  get city() { return tr("collections.review.kindCity"); },
};

type Selected = { kind: "countries" } | { kind: "continents" } | { kind: "builtin"; id: BuiltinCollection } | { kind: "custom"; id: string };
const sameSel = (a: Selected, b: Selected) => a.kind === b.kind && ("id" in a ? a.id : "") === ("id" in b ? b.id : "");

export function CollectionsView({ data, tabs }: { data: CollectionsData; tabs: React.ReactNode }) {
  const t = useTranslations();
  const [selected, setSelected] = useState<Selected>({ kind: "builtin", id: "unesco" });
  const [creating, setCreating] = useState(false);
  const visitedFlags = data.flags.filter((f) => f.status === "visited").length;
  const plannedFlags = data.flags.filter((f) => f.status === "planned").length;
  const progress = {
    unesco: progressOf(data.builtin.unesco),
    capitals: progressOf(data.builtin.capitals),
    wonders: progressOf(data.builtin.wonders),
  };
  const custom = data.custom.find((c) => selected.kind === "custom" && c.id === selected.id) ?? null;

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader eyebrow={t("stats.tabs.overview")} title={t("nav.travelStats")} description={t("collections.description")} />
      {tabs}
      {data.missing && (
        <div className="card flex items-start gap-3 p-4 text-sm" role="status">
          <DatabaseZap className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
          <div>
            <p className="font-medium">{t("collections.migrationTitle")}</p>
            <p className="text-muted">{t("collections.migrationBody")}</p>
          </div>
        </div>
      )}
      {data.suggestions.length > 0 && <ReviewPanel suggestions={data.suggestions} />}

      <section aria-label={t("stats.tabs.collections")}>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          <CollectionCard icon={<Flag className="size-5" />} title={t("achievements.groups.countries")} progress={{ visited: visitedFlags, planned: plannedFlags, wishlist: 0, total: 195 }} active={selected.kind === "countries"} onClick={() => setSelected({ kind: "countries" })} />
          <CollectionCard icon={<Globe2 className="size-5" />} title={t("stats.continents")} progress={{ visited: data.continentsVisited, planned: 0, wishlist: 0, total: 7 }} active={selected.kind === "continents"} onClick={() => setSelected({ kind: "continents" })} />
          {(Object.keys(BUILTIN_META) as BuiltinCollection[]).map((id) => {
            const M = BUILTIN_META[id];
            return <CollectionCard key={id} icon={<M.icon className="size-5" />} title={M.title} progress={progress[id]} active={sameSel(selected, { kind: "builtin", id })} onClick={() => setSelected({ kind: "builtin", id })} />;
          })}
          {data.custom.map((c) => (
            <CollectionCard
              key={c.id}
              icon={c.icon ? <Emoji emoji={c.icon} className="text-xl" /> : <List className="size-5" />}
              title={c.name}
              progress={progressOf(c.items)}
              active={sameSel(selected, { kind: "custom", id: c.id })}
              onClick={() => setSelected({ kind: "custom", id: c.id })}
            />
          ))}
          <li>
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={data.missing}
              className="flex h-full min-h-[112px] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border p-4 text-sm font-medium text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
            >
              <Plus className="size-5" aria-hidden /> {t("collections.newCollection")}
            </button>
          </li>
        </ul>
      </section>

      {selected.kind === "countries" && <FlagCollection flags={data.flags} />}
      {selected.kind === "continents" && <ContinentsCard rows={data.continents} />}
      {selected.kind === "builtin" && <BuiltinDetail key={selected.id} collection={selected.id} states={data.builtin[selected.id]} data={data} />}
      {custom && <CustomDetail key={custom.id} collection={custom} data={data} onDeleted={() => setSelected({ kind: "builtin", id: "unesco" })} />}

      <p className="text-xs text-muted">{tr("collections.snapshotNote", { date: fmtDate(data.snapshot) })}</p>
      {creating && <CollectionDialog open onOpenChange={setCreating} initial={null} />}
    </PageTransition>
  );
}

function CollectionCard({ icon, title, progress, active, onClick }: { icon: React.ReactNode; title: string; progress: Progress; active: boolean; onClick: () => void }) {
  const t = useTranslations();
  const pct = progress.total ? (progress.visited / progress.total) * 100 : 0;
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={cn("card flex h-full w-full flex-col gap-2 p-4 text-start transition-colors hover:border-ink/30", active && "border-accent outline outline-2 -outline-offset-1 outline-accent")}
      >
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">{icon}</span>
          <span className="min-w-0 flex-1 truncate">{title}</span>
        </span>
        <span className="num font-display text-2xl font-semibold">
          {progress.visited}
          <span className="text-sm font-normal text-muted"> / {progress.total}</span>
        </span>
        <Bar value={pct} color="var(--visited)" />
        <span className="text-xs text-muted">{progress.planned ? t("collections.card.planned", { count: progress.planned }) : t("collections.card.nothingPlanned")}</span>
      </button>
    </li>
  );
}

/** "To review (N)": every "Did you visit…?" across the built-in collections. */
function ReviewPanel({ suggestions }: { suggestions: Suggestion[] }) {
  const t = useTranslations();
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const open = suggestions.filter((s) => !done.has(`${s.collection}|${s.key}`));
  if (!open.length) return null;
  const shown = showAll ? open : open.slice(0, 5);
  const answer = (s: Suggestion, yes: boolean) =>
    start(async () => {
      const res = await answerSuggestion(s.collection, s.key, yes, { kind: s.evidence.kind, id: s.evidence.id, date: s.evidence.date, tripId: s.evidence.tripId });
      if (!res.ok) return void toast.error(res.error);
      setDone((d) => new Set(d).add(`${s.collection}|${s.key}`));
      toast.success(yes ? t("collections.review.markedVisited", { name: s.name }) : t("collections.review.notAskedAgain"));
    });
  return (
    <section className="card p-5" aria-label={t("collections.review.title", { count: open.length })}>
      <h2 className="mb-1 text-lg font-semibold">{t("collections.review.title", { count: open.length })}</h2>
      <p className="mb-3 text-sm text-muted">{t("collections.review.description")}</p>
      <ul className="flex flex-col divide-y divide-border">
        {shown.map((s) => (
          <li key={`${s.collection}|${s.key}`} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t("collections.review.question", { name: s.name })}</p>
              <p className="text-xs text-muted">
                {BUILTIN_META[s.collection].title} · {EVIDENCE_LABEL[s.evidence.kind]}: {s.evidence.name || t("common.untitled")}
                {s.evidence.date ? `, ${fmtDate(s.evidence.date)}` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={pending} onClick={() => answer(s, true)}>
                <Check /> {t("collections.review.yes")}
              </Button>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => answer(s, false)}>
                <X /> {t("collections.review.no")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {open.length > 5 && (
        <Button variant="link" size="sm" className="mt-2" onClick={() => setShowAll((v) => !v)}>
          {showAll ? t("common.showFewer") : t("common.showAllCount", { count: open.length })}
        </Button>
      )}
    </section>
  );
}

type StatusFilter = ItemStatus | "none" | "all";
const PAGE = 120;

function Filters({ query, setQuery, country, setCountry, countries, status, setStatus, type, setType, showType }: { query: string; setQuery: (v: string) => void; country: string; setCountry: (v: string) => void; countries: string[]; status: StatusFilter; setStatus: (v: StatusFilter) => void; type: HeritageType | "all"; setType: (v: HeritageType | "all") => void; showType: boolean }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[12rem] flex-1">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("collections.filters.search")} aria-label={t("collections.filters.searchLabel")} className="ps-9" />
      </div>
      <NativeSelect aria-label={t("collections.filters.country")} value={country} onChange={(e) => setCountry(e.target.value)} className="w-48">
        <option value="">{t("collections.filters.allCountries")}</option>
        {countries.map((c) => (
          <option key={c} value={c}>
            {countryFlag(c)} {countryName(c)}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect aria-label={t("collections.filters.status")} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="w-36">
        <option value="all">{t("collections.filters.anyStatus")}</option>
        <option value="visited">{t("collections.statuses.visited")}</option>
        <option value="planned">{t("stats.planned")}</option>
        <option value="wishlist">{t("collections.statuses.wishlist")}</option>
        <option value="none">{t("collections.statuses.noStatus")}</option>
      </NativeSelect>
      {showType && (
        <NativeSelect aria-label={t("collections.filters.type")} value={type} onChange={(e) => setType(e.target.value as HeritageType | "all")} className="w-36">
          <option value="all">{t("collections.filters.anyType")}</option>
          <option value="cultural">{t("collections.types.cultural")}</option>
          <option value="natural">{t("collections.types.natural")}</option>
          <option value="mixed">{t("collections.types.mixed")}</option>
        </NativeSelect>
      )}
    </div>
  );
}

function StatusChip({ status, derived }: { status: ItemStatus | null; derived?: boolean }) {
  if (!status) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: `color-mix(in srgb, ${STATUS_COLOR[status]} 16%, transparent)`, color: STATUS_COLOR[status] }}>
      {STATUS_LABEL[status]}
      {derived ? <span className="font-normal opacity-80">· {tr("collections.statuses.fromPlans")}</span> : null}
    </span>
  );
}

function useCollectionFilters<T extends { item: { name: string; countries: string[]; type?: HeritageType }; status: ItemStatus | null }>(states: T[]) {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [type, setType] = useState<HeritageType | "all">("all");
  const countries = useMemo(() => [...new Set(states.flatMap((s) => s.item.countries))].sort((a, b) => compareText(countryName(a), countryName(b))), [states]);
  const shown = useMemo(() => filterStates(states, { query, country: country || null, status, type }, countryName), [states, query, country, status, type]);
  return { shown, filters: { query, setQuery, country, setCountry, countries, status, setStatus, type, setType } };
}

function BuiltinDetail({ collection, states, data }: { collection: BuiltinCollection; states: ItemState[]; data: CollectionsData }) {
  const t = useTranslations();
  const M = BUILTIN_META[collection];
  const [view, setView] = useState<"map" | "list">("list");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<ItemState | null>(null);
  const { shown, filters } = useCollectionFilters(states);
  const p = progressOf(states);
  const current = states.find((s) => s.item.key === open) ?? null;
  const mapItems: MapItem[] = useMemo(() => shown.map((s) => ({ key: s.item.key, name: s.item.name, lat: s.item.lat, lng: s.item.lng, status: s.status })), [shown]);
  return (
    <section className="card flex flex-col gap-4 p-5" aria-label={M.title}>
      <DetailHeader icon={<M.icon className="size-5 text-accent" />} title={M.title} description={M.blurb} progress={p} view={view} setView={setView} />
      <Filters {...filters} showType={collection === "unesco"} />
      <p className="text-xs text-muted">
        {shown.length === states.length ? `${states.length} items` : t("collections.detail.itemCountFiltered", { shown: shown.length, total: states.length })}
      </p>
      {view === "map" ? (
        <div className="h-[420px] overflow-hidden rounded-xl border border-border">
          <CollectionMap items={mapItems} selected={open} onPick={setOpen} label={t("collections.detail.mapLabel", { name: M.title })} />
        </div>
      ) : shown.length ? (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {shown.slice(0, limit).map((s) => (
              <li key={s.item.key}>
                <button type="button" className="flex w-full items-center gap-3 py-2.5 text-start hover:bg-surface-2/60" onClick={() => setOpen(s.item.key)}>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s.status ?? "none"] }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.item.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {s.item.countries.map((c) => `${countryFlag(c)} ${countryName(c)}`).join(", ")}
                      {s.item.type ? ` · ${TYPE_LABEL[s.item.type]}` : ""}
                      {s.item.year ? ` · ${s.item.year}` : ""}
                    </span>
                  </span>
                  {s.suggestion && <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">{t("collections.review.toReview")}</span>}
                  <StatusChip status={s.status} derived={s.derived} />
                </button>
              </li>
            ))}
          </ul>
          {shown.length > limit && (
            <Button variant="secondary" size="sm" className="self-center" onClick={() => setLimit((n) => n + PAGE)}>
              {tr("common.showMoreCount", { count: Math.min(PAGE, shown.length - limit) })}
            </Button>
          )}
        </>
      ) : (
        <p className="py-6 text-center text-sm text-muted">{t("collections.detail.nothingMatches")}</p>
      )}
      {current && (
        <ItemDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          title={current.item.name}
          description={[current.item.countries.map(countryName).join(", "), current.item.type ? TYPE_LABEL[current.item.type] : null, current.item.year ? tr("collections.types.inscribed", { year: current.item.year }) : null].filter(Boolean).join(" · ")}
          initial={{
            status: current.stored?.status ?? null,
            visited_on: current.stored?.visited_on ?? null,
            place_id: current.stored?.place_id ?? null,
            memory_id: current.stored?.memory_id ?? null,
            trip_id: current.stored?.trip_id ?? null,
            note: current.stored?.note ?? null,
          }}
          derivedHint={current.derived && current.plannedBy ? t("collections.detail.derivedHint", { name: current.plannedBy.name }) : null}
          links={data.links}
          onSave={(v) => saveBuiltinItem(collection, current.item.key, v)}
        >
          {collection !== "capitals" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => {
                setAdding(current);
                setOpen(null);
              }}
            >
              <CalendarPlus /> {t("collections.detail.addToTrip")}
            </Button>
          )}
        </ItemDialog>
      )}
      {adding && <AddToTripDialog open onOpenChange={(o) => !o && setAdding(null)} item={adding.item} trips={data.links.trips} />}
    </section>
  );
}

function DetailHeader({ icon, title, description, progress, view, setView, actions }: { icon: React.ReactNode; title: string; description?: string | null; progress: Progress; view: "map" | "list"; setView: (v: "map" | "list") => void; actions?: React.ReactNode }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          {icon} {title}
        </h2>
        {description && <p className="text-sm text-muted">{description}</p>}
        <p className="num mt-1 text-sm">
          {tr("collections.detail.progress", { visited: progress.visited, total: progress.total, planned: progress.planned })}
          {progress.wishlist ? ` · Wishlist ${progress.wishlist}` : ""}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {actions}
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { value: "map", label: t("collections.detail.map"), icon: <MapIcon /> },
            { value: "list", label: t("collections.detail.list"), icon: <List /> },
          ]}
        />
      </div>
    </div>
  );
}

function CustomDetail({ collection, data, onDeleted }: { collection: CustomCollectionView; data: CollectionsData; onDeleted: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const confirm = useConfirm();
  const [view, setView] = useState<"map" | "list">("list");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const states = useMemo(() => collection.items.map((i) => ({ ...i, item: { name: i.name, countries: i.countries } })), [collection.items]);
  const { shown, filters } = useCollectionFilters(states);
  const p = progressOf(collection.items);
  const current = collection.items.find((i) => i.id === open) ?? null;
  const existing = useMemo(() => new Set(collection.items.map((i) => i.key)), [collection.items]);
  const mapItems: MapItem[] = useMemo(() => shown.flatMap((s) => (s.lat != null && s.lng != null ? [{ key: s.id, name: s.name, lat: s.lat, lng: s.lng, status: s.status }] : [])), [shown]);
  const index = data.custom.findIndex((c) => c.id === collection.id);
  const filtered = shown.length !== collection.items.length;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.failed"));
      if (done) toast.success(done);
      router.refresh();
    });
  const moveCollection = (dir: -1 | 1) => {
    const ids = data.custom.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    run(() => reorderCollections(ids));
  };
  const moveItem = (item: CustomItemView, dir: -1 | 1) => {
    const ids = collection.items.map((i) => i.id);
    const i = ids.indexOf(item.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    run(() => reorderCustomItems(collection.id, ids));
  };

  return (
    <section className="card flex flex-col gap-4 p-5" aria-label={collection.name}>
      <DetailHeader
        icon={collection.icon ? <Emoji emoji={collection.icon} className="text-xl" /> : <List className="size-5 text-accent" />}
        title={collection.name}
        description={collection.description}
        progress={p}
        view={view}
        setView={setView}
        actions={
          <>
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus /> {t("collections.custom.add")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label={t("collections.custom.actions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing(true)}>
                  <Pencil /> {t("collections.custom.edit")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={index <= 0 || pending} onSelect={() => moveCollection(-1)}>
                  <ArrowLeft /> {t("collections.custom.moveEarlier")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={index >= data.custom.length - 1 || pending} onSelect={() => moveCollection(1)}>
                  <ArrowRight /> {t("collections.custom.moveLater")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-danger"
                  onSelect={async () => {
                    if (!(await confirm({ title: t("collections.custom.deleteTitle", { name: collection.name }), description: t("stats.collectionsView.itsItemsGoPlacesStay", { itemsCount: collection.items.length }), confirmLabel: t("collections.custom.delete") }))) return;
                    start(async () => {
                      const res = await deleteCollection(collection.id);
                      if (!res.ok) return void toast.error(res.error);
                      toast.success(t("collections.custom.deleted"));
                      onDeleted();
                      router.refresh();
                    });
                  }}
                >
                  <Trash2 /> {t("collections.custom.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {collection.items.length > 0 && <Filters {...filters} showType={false} />}
      {!collection.items.length ? (
        <p className="py-6 text-center text-sm text-muted">{t("collections.custom.empty")}</p>
      ) : view === "map" ? (
        <div className="h-[420px] overflow-hidden rounded-xl border border-border">
          <CollectionMap items={mapItems} selected={open} onPick={setOpen} label={t("collections.detail.mapLabel", { name: collection.name })} />
        </div>
      ) : shown.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-start hover:bg-surface-2/60" onClick={() => setOpen(s.id)}>
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s.status ?? "none"] }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.name}</span>
                  {s.countries[0] && (
                    <span className="block truncate text-xs text-muted">
                      {countryFlag(s.countries[0])} {countryName(s.countries[0])}
                    </span>
                  )}
                </span>
                <StatusChip status={s.status} />
              </button>
              {!filtered && (
                <span className="flex shrink-0">
                  <Button size="icon-sm" variant="ghost" aria-label={t("collections.custom.moveUp", { name: s.name })} disabled={pending || s.id === collection.items[0]?.id} onClick={() => moveItem(s, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={t("collections.custom.moveDown", { name: s.name })} disabled={pending || s.id === collection.items.at(-1)?.id} onClick={() => moveItem(s, 1)}>
                    <ArrowDown />
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-muted">{t("collections.detail.nothingMatches")}</p>
      )}
      {current && (
        <ItemDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          title={current.name}
          description={current.countries[0] ? countryName(current.countries[0]) : undefined}
          initial={{ status: current.stored.status, visited_on: current.stored.visited_on, place_id: current.stored.place_id, memory_id: current.stored.memory_id, trip_id: current.stored.trip_id, note: current.stored.note, name: current.name }}
          links={data.links}
          editName
          onSave={(v) => saveCustomItem(current.id, v)}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start text-danger"
            disabled={pending}
            onClick={() => {
              setOpen(null);
              run(() => removeCustomItem(current.id), tr("collections.custom.removed", { name: current.name }));
            }}
          >
            <Trash2 /> {t("collections.custom.remove")}
          </Button>
        </ItemDialog>
      )}
      {adding && <AddItemDialog open onOpenChange={setAdding} collectionId={collection.id} links={data.links} existing={existing} />}
      {editing && <CollectionDialog open onOpenChange={setEditing} initial={collection} />}
    </section>
  );
}
