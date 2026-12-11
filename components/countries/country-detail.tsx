"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  BookOpenCheck,
  Building2,
  CalendarClock,
  CalendarDays,
  Camera,
  CircleCheck,
  Clock,
  Coins,
  Leaf,
  FileText,
  Globe2,
  Home,
  Info,
  Languages,
  Landmark,
  LifeBuoy,
  MapPin,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Route,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import { budgetBar, budgetTotals, localAmount } from "@/lib/country-budget";
import { countryFacts } from "@/lib/country-facts";
import { entryBadge } from "@/lib/country-list";
import type { DocSlot } from "@/lib/document-slots";
import { formatHourDiff, offsetMinutesAt } from "@/lib/timezones";
import { MemoriesTab } from "./memories-tab";
import { DocumentsTab } from "./documents-tab";
import { NotesPreview, type ZoneInfo } from "./essentials-tab";
import { toast } from "sonner";
import { deleteTripCountry, saveCountryNotes, setCountryStatus } from "@/actions/countries";
import { getCountry } from "@/lib/countries";
import { daysBetween, durationLabel, fmtRange, todayIso } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { CityVM, CountryVM, MemoryVM, PlaceVM } from "@/lib/data";
import type { DocumentRow, Expense, ItineraryDay, ItineraryItem } from "@/lib/types";
import { entryWarnings, passportProblem } from "@/lib/entry";
import type { PlaceLinks } from "@/lib/place-duplicates";
import { cn } from "@/lib/utils";
import { useStuck } from "@/hooks/use-stuck";
import { CitySortGrid } from "@/components/countries/city-sort-grid";
import { CoverActions } from "@/components/cover/cover-actions";
import { EmptyState } from "@/components/common/empty-state";
import { FlagChip } from "@/components/common/flag";
import { Hero, HeroButton } from "@/components/common/hero";
import { PageTransition } from "@/components/common/motion";
import { NotesEditor } from "@/components/common/notes-editor";
import { SectionTitle } from "@/components/common/page-header";
import { GeoStatusChip } from "@/components/common/status-chip";
import { MapView } from "@/components/map/map";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/misc";
import { NativeSelect } from "@/components/ui/input";
import { COUNTRY_GROUPS, resolveCountryTab, type CountryGroup, type CountrySub, type CountryTab } from "@/lib/country-tabs";
import { useWorkspace } from "@/components/shell/workspace";
import { CountryEditDialog, type CountryEditContext } from "./country-edit-dialog";
import type { LegView } from "@/lib/server/route-data";
import type { LegCost, MapLeg } from "@/lib/leg-costs";
import { transportMeta } from "@/lib/transport";
import type { MapMarker } from "@/components/map/map";
import { JetLagChip } from "@/components/route/jetlag-chip";
import { TransportChip } from "@/components/route/transport-chip";
import { zoneCity } from "@/lib/timezones";
import type { ClimateStop } from "@/lib/climate";
import { CityVerdicts } from "@/components/climate/city-verdicts";
import type { InfoOverride } from "@/lib/country-info";
import { EssentialsTab } from "./essentials-tab";
import { EntryTab, type EntryDocument } from "@/components/entry/entry-tab";
import { listReturnHref } from "@/hooks/use-list-return";
import { usePageTitle } from "@/hooks/use-page-title";
import { BudgetTab } from "./budget-tab";
import { ItineraryTab } from "./itinerary-tab";
import { PlacesTab } from "./places-tab";
import type { CountryReview, EntryRequirement } from "@/lib/types";
import { hasLeft } from "@/lib/closing-notes";
import { combinedNotes } from "@/lib/country-notes";
import { DateShiftDialog } from "@/components/route/date-shift-dialog";
import { ClosingNotesCard, ClosingNotesDialog } from "./closing-notes";

const GROUP_TABS: { value: CountryGroup; label: string; icon: typeof Info }[] = [
  { value: "overview", get label() { return tr("countries.tabs.overview"); }, icon: Info },
  { value: "plan", get label() { return tr("countries.tabs.plan"); }, icon: Route },
  { value: "prepare", get label() { return tr("countries.tabs.prepare"); }, icon: ShieldCheck },
  { value: "budget", get label() { return tr("countries.tabs.budget"); }, icon: Wallet },
  { value: "journal", get label() { return tr("countries.tabs.journal"); }, icon: BookOpen },
];

const SUB_TABS: Record<CountrySub, { label: string; icon: typeof Info }> = {
  cities: { get label() { return tr("countries.tabs.cities"); }, icon: Building2 },
  itinerary: { get label() { return tr("countries.tabs.itinerary"); }, icon: CalendarDays },
  places: { get label() { return tr("countries.tabs.places"); }, icon: MapPin },
  entry: { get label() { return tr("countries.tabs.entry"); }, icon: ShieldCheck },
  essentials: { get label() { return tr("countries.tabs.essentials"); }, icon: LifeBuoy },
  documents: { get label() { return tr("countries.tabs.documents"); }, icon: FileText },
  memories: { get label() { return tr("countries.tabs.memories"); }, icon: Camera },
  notes: { get label() { return tr("countries.tabs.notes"); }, icon: NotebookPen },
};

/** One tab's content. Only the open one is rendered. */
function Panel({ value, open, children }: { value: string; open: string; children: React.ReactNode }) {
  if (value !== open) return null;
  return (
    <div role="tabpanel" id={`country-panel-${value}`} className="pt-6 outline-none">
      {children}
    </div>
  );
}

/** A small dot that says a tab needs attention; the label says it for screen readers. */
function AttentionDot() {
  const t = useTranslations();
  return (
    <span className="size-2 shrink-0 rounded-full bg-danger" title={t("countries.tabs.needsAttention")}>
      <span className="sr-only">{t("countries.tabs.needsAttention")}</span>
    </span>
  );
}


export function CountryDetail({
  legCosts,
  editContext,
  mapLegs = [],
  legs,
  climateStops,
  infoOverride,
  entry,
  country,
  attribution,
  cities,
  places,
  days,
  items,
  expenses,
  memories,
  documents,
  passportId,
  placeLinks,
  baseCurrency,
  initialTab,
  openEdit,
  budgetCity = null,
  closing,
  fx,
  zones,
  slots,
  food,
}: {
  /** The Food log's Must-try dishes card, rendered on the server. */
  food?: React.ReactNode;
  legCosts: LegCost[];
  editContext?: CountryEditContext;
  /** The way in and, for the last country, the way home, drawn dashed on the map. */
  mapLegs?: MapLeg[];
  legs: LegView[];
  climateStops: ClimateStop[];
  infoOverride: InfoOverride;
  entry: { requirement: EntryRequirement | null; tripId?: string; countryCode?: string; suggestionsOn?: boolean; passportCountry: string | null; passportExpiry: string | null; documents: EntryDocument[] };
  country: CountryVM;
  attribution: string | null;
  cities: CityVM[];
  places: PlaceVM[];
  days: ItineraryDay[];
  items: ItineraryItem[];
  expenses: Expense[];
  memories: MemoryVM[];
  documents: DocumentRow[];
  /** The passport that counts for this stay. Its row carries what its expiry means for these dates. */
  passportId: string | null;
  placeLinks: Record<string, PlaceLinks>;
  baseCurrency: string;
  initialTab: CountryTab;
  openEdit: boolean;
  /** From the city page's budget card: the Budget tab opens on this city. */
  budgetCity?: string | null;
  closing: { available: boolean; review: CountryReview | null; hotels: string[] };
  /** How much of the local currency one unit of the base currency buys, from the cached daily rate. */
  fx: { rate: number; code: string; approximate: boolean } | null;
  zones: ZoneInfo;
  slots: DocSlot[];
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  usePageTitle(country.name);
  const router = useRouter();
  const confirm = useConfirm();
  const [loc, setLoc] = useState<CountryTab>(initialTab);
  /** The sub-tab last open in each group, so coming back to "Plan" reopens where I was. */
  const lastSub = useRef<Partial<Record<CountryGroup, CountrySub>>>(initialTab.sub ? { [initialTab.tab]: initialTab.sub } : {});
  const open = loc.sub ?? loc.tab;
  const [editOpen, setEditOpen] = useState(openEdit);
  const [closingOpen, setClosingOpen] = useState(false);
  const [shifting, setShifting] = useState(false);
  const [, start] = useTransition();
  const info = getCountry(country.code);
  const money = (n: number) => formatMoney(n, baseCurrency);
  const totals = budgetTotals(expenses, legCosts, country.budget);
  const bar = budgetBar(totals);
  const citiesWithDays = cities.filter((c) => days.some((d) => d.city_id === c.id)).length;
  const notes = combinedNotes(country.notes, infoOverride?.notes);
  const nights = daysBetween(country.arrive_date, country.depart_date);
  const cityMarkers: MapMarker[] = cities.filter((c) => c.lat != null && c.lng != null).map((c, i) => ({ id: c.id, lat: c.lat!, lng: c.lng!, label: c.name, number: i + 1 }));
  // Home (or the previous country) and a transport icon halfway along each leg in and out.
  const legEnds = new Map<string, MapMarker>();
  for (const l of mapLegs) {
    for (const end of [l.from, l.to]) {
      if (cityMarkers.some((m) => m.label === end.name)) continue;
      legEnds.set(end.name, { id: `end:${end.name}`, lat: end.lat, lng: end.lng, label: end.home ? tx("countries.detail.homeNamed", { name: end.name }) : end.name, icon: end.home ? <Home /> : <MapPin /> });
    }
  }
  const legIcons: MapMarker[] = mapLegs.map((l) => {
    const Icon = transportMeta(l.mode).icon;
    return { id: `leg:${l.key}`, lat: (l.from.lat + l.to.lat) / 2, lng: (l.from.lng + l.to.lng) / 2, label: `${l.from.name} → ${l.to.name}`, icon: <Icon /> };
  });
  const markers = [...cityMarkers, ...legEnds.values(), ...legIcons];
  const mapLines = mapLegs.map((l) => ({ id: l.key, from: [l.from.lat, l.from.lng] as [number, number], to: [l.to.lat, l.to.lng] as [number, number] }));

  const legIn = legs.find((l) => l.fromTripCountryId !== country.id) ?? null;
  const entryNow = entryWarnings(entry.requirement, { arrive: country.arrive_date, depart: country.depart_date, today: todayIso(), passportExpiry: entry.passportExpiry, passportCountry: entry.passportCountry });
  const reverify = entryNow.some((w) => w.id === "recheck");
  const badge = entryBadge(entry.requirement);
  const facts1 = countryFacts(country.code);
  // The difference on the arrival day, so a clock change before the trip is already counted.
  const at = country.arrive_date ? new Date(`${country.arrive_date}T12:00:00Z`) : new Date();
  const zone = zones.cities.find((c) => c.tz)?.tz ?? zones.countryTz;
  const hourDiff = zone && zones.homeTz ? (offsetMinutesAt(zone, at) - offsetMinutesAt(zones.homeTz, at)) / 60 : null;
  const passportIssue = passportProblem(entry.requirement, { arrive: country.arrive_date, depart: country.depart_date, today: todayIso(), passportExpiry: entry.passportExpiry, passportCountry: entry.passportCountry });
  // Dots on the tabs: what still needs doing in each place.
  const attention: Partial<Record<CountryGroup | CountrySub, boolean>> = {
    entry: reverify || entryNow.some((w) => w.level !== "info"),
    documents: slots.some((x) => !x.done || x.warning),
    budget: bar.over,
  };
  attention.prepare = attention.entry || attention.documents;
  const subs = COUNTRY_GROUPS[loc.tab] as readonly CountrySub[];
  const groupLabel = GROUP_TABS.find((g) => g.value === loc.tab)!.label;
  const tabsRoot = useRef<HTMLDivElement>(null);
  const tabsList = useRef<HTMLDivElement>(null);
  const tabsBar = useRef<HTMLDivElement>(null);
  const tabsStuck = useStuck(tabsBar);

  // On a phone the tabs scroll sideways: keep the open one in view, including when the page opens on it.
  useEffect(() => {
    const list = tabsList.current;
    const active = list?.querySelector<HTMLElement>('[data-state="active"]');
    if (list && active) list.scrollTo({ left: active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2 });
  }, [loc.tab]);

  /** Opens a group (at its last sub-tab) or a sub-tab by name. */
  const changeTab = (target: string) => {
    const next = target in COUNTRY_GROUPS ? resolveCountryTab(target, lastSub.current[target as CountryGroup]) : resolveCountryTab(target);
    if (next.sub) lastSub.current[next.tab] = next.sub;
    setLoc(next);
    // Past the top of the tabs, a shorter tab would otherwise drop the page somewhere unrelated. Start the new one at its top.
    const root = tabsRoot.current;
    const list = tabsList.current;
    if (root && list) {
      const stuckAt = parseFloat(getComputedStyle(tabsBar.current ?? list).top) || 0;
      const top = root.getBoundingClientRect().top;
      if (top < stuckAt) window.scrollBy({ top: top - stuckAt });
    }
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next.tab);
    if (next.sub) url.searchParams.set("sub", next.sub);
    else url.searchParams.delete("sub");
    url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
  };

  const onDelete = async () => {
    if (!(await confirm({ title: tx("countries.detail.removeTitle", { country: country.name }), description: tx("countries.detail.removeBody"), confirmLabel: tx("countries.detail.removeAction") }))) return;
    start(async () => {
      const res = await deleteTripCountry(country.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("countries.detail.removed", { country: country.name }));
      router.push("/countries");
    });
  };

  const markVisited = () =>
    start(async () => {
      const res = await setCountryStatus(country.id, "visited");
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("countries.detail.markedVisited", { country: country.name }));
      // Marking it visited is the moment of leaving, so that's when the notes get asked for.
      if (closing.available && !closing.review?.completed_at) setClosingOpen(true);
    });

  const facts = [
    { icon: Landmark, label: tx("countries.detail.capital"), value: info?.capital.join(", ") || "—" },
    { icon: Coins, label: tx("common.currency"), value: info?.currencies.map((c) => `${c.name} (${c.code}${c.symbol ? ` · ${c.symbol}` : ""})`).join(", ") || "—" },
    { icon: Languages, label: tx("countries.detail.languages"), value: info?.languages.join(", ") || "—" },
    { icon: Globe2, label: tx("common.region"), value: [info?.subregion, info?.region].filter(Boolean).join(", ") || "—" },
    { icon: Phone, label: tx("countries.detail.callingCode"), value: info?.idd ?? "—" },
    { icon: MapPin, label: tx("countries.detail.area"), value: info?.area ? `${Math.round(info.area).toLocaleString("en-US")} km²` : "—" },
  ];

  return (
    <PageTransition className="flex flex-col gap-4 sm:gap-6">
      <nav aria-label={tx("countries.detail.breadcrumb")} className="-mb-1 sm:-mb-2">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm">
          <li className="shrink-0">
            <Link
              href="/countries"
              onClick={(e) => {
                const href = listReturnHref();
                if (!href || e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                router.push(href);
              }}
              className="inline-flex min-h-9 items-center font-medium text-muted hover:text-ink"
            >
              {tx("common.countries")}
            </Link>
          </li>
          <li aria-hidden className="shrink-0 text-muted">
            →
          </li>
          <li aria-current="page" className="min-w-0 truncate font-medium">
            {country.name}
          </li>
        </ol>
      </nav>
      <Hero
        coverUrl={country.cover_url}
        seed={country.code}
        flag={country.flag}
        alt={country.name}
        topLeft={
          <Link href={`/trips/${country.trip_id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/40 px-3 text-xs font-medium text-white backdrop-blur-md hover:bg-black/55">
            ← {country.trip_title}
          </Link>
        }
        actions={
          <>
            <CoverActions kind="country" id={country.id} attribution={attribution} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <HeroButton aria-label={tx("countries.detail.actions")} className="w-9 justify-center px-0">
                  <MoreHorizontal />
                </HeroButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil /> {tx("countries.detail.editFields")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShifting(true)}>
                  <CalendarClock /> {tx("countries.detail.shiftFromHere")}
                </DropdownMenuItem>
                {!(country.arrive_date && country.depart_date) && country.status !== "visited" && (
                  <DropdownMenuItem onSelect={markVisited}>
                    <CircleCheck /> {tx("countries.detail.markVisitedNoDates")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setClosingOpen(true)}>
                  <BookOpenCheck /> {tx("countries.detail.closingNotes")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={onDelete}>
                  <Trash2 /> {tx("countries.detail.removeFromTrip")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <FlagChip code={country.code} size="lg" onPhoto />
          <GeoStatusChip status={country.display} onPhoto />
          <JetLagChip jetlag={legIn?.jetlag} onPhoto from={legIn?.fromName} />
        </div>
        <h1 className="mt-3 text-[40px] font-semibold leading-none sm:text-[56px]">{country.name}</h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/85">
          <span>{fmtRange(country.arrive_date, country.depart_date)} · {durationLabel(country.arrive_date, country.depart_date, days.length)}</span>
        </p>
        <div className="mt-4">
          <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)} className="border-white/20 bg-white/15 text-white backdrop-blur hover:bg-white/25">
            <Pencil /> {country.arrive_date ? tx("common.editDetails") : tx("common.setDates")}
          </Button>
        </div>
      </Hero>

      <div ref={tabsRoot}>
        {/* Just under the top bar, which is 56px tall and 64px from md up. */}
        <div ref={tabsBar} className={cn("sticky top-14 z-20 -mx-4 bg-bg px-4 pb-2 pt-1 transition-shadow md:top-16 md:-mx-8 md:px-8", tabsStuck && "border-b border-border shadow-[0_6px_12px_-10px_rgb(0_0_0/.3)]")}>
          <div className="relative">
            <div ref={tabsList} role="tablist" aria-label={tx("countries.tabs.label")} className="scrollbar-none -mx-1 flex items-center gap-1 overflow-x-auto border-b border-border px-1">
              {GROUP_TABS.map((t) => {
                const active = loc.tab === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    id={`country-tab-${t.value}`}
                    aria-selected={active}
                    data-state={active ? "active" : "inactive"}
                    onClick={() => changeTab(t.value)}
                    className="relative -mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted transition-colors hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink [&_svg]:size-4"
                  >
                    <t.icon /> {t.label}
                    {attention[t.value] && <AttentionDot />}
                  </button>
                );
              })}
            </div>
            {/* On a phone the row scrolls: faded edges say there is more. */}
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-bg to-transparent md:hidden" />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-bg to-transparent md:hidden" />
          </div>
          {subs.length > 0 && loc.sub && (
            <>
              <div role="tablist" aria-label={tx("countries.tabs.groupSections", { group: groupLabel })} className="mt-2 hidden rounded-[10px] border border-border bg-surface p-0.5 md:inline-flex">
                {subs.map((v) => {
                  const meta = SUB_TABS[v];
                  return (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      id={`country-tab-${v}`}
                      aria-selected={loc.sub === v}
                      aria-controls={`country-panel-${v}`}
                      onClick={() => changeTab(v)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium text-muted transition-colors hover:text-ink aria-selected:bg-ink aria-selected:text-bg [&_svg]:size-3.5"
                    >
                      <meta.icon /> {meta.label}
                      {attention[v] && <AttentionDot />}
                    </button>
                  );
                })}
              </div>
              <NativeSelect value={loc.sub} onChange={(e) => changeTab(e.target.value)} aria-label={tx("countries.tabs.groupSections", { group: groupLabel })} className="mt-2 md:hidden">
                {subs.map((v) => (
                  <option key={v} value={v}>
                    {SUB_TABS[v].label}
                    {attention[v] ? " (needs attention)" : ""}
                  </option>
                ))}
              </NativeSelect>
            </>
          )}
        </div>

        <Panel value="overview" open={open}>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
              <section className="card overflow-hidden">
                <MapView
                  className="h-72"
                  markers={cityMarkers.length ? markers : []}
                  polyline
                  lines={mapLines}
                  hideLabels={cities.map((c) => c.name)}
                  zoomTo={mapLines.length ? { label: tx("countries.detail.zoomToCountry"), ids: cityMarkers.map((m) => m.id) } : undefined}
                  emptyLabel={tx("countries.detail.mapEmpty")}
                  onMarkerClick={(id) => cityMarkers.some((m) => m.id === id) && router.push(`/cities/${id}`)}
                />
                <div className="flex flex-col gap-2 p-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{tx("countries.detail.progress")}</span>
                    <span className="num text-muted">
                      {tr("countries.detail.citiesPlanned", { done: citiesWithDays, total: cities.length })}
                    </span>
                  </div>
                  <Progress value={cities.length ? (citiesWithDays / cities.length) * 100 : 0} color="var(--visited)" />
                </div>
              </section>
              {legs.length > 0 && (
                <section className="card p-5" aria-label={tx("countries.detail.gettingHere")}>
                  <SectionTitle>{tx("countries.detail.gettingHereShort")}</SectionTitle>
                  <ol className="flex flex-col gap-3">
                    {legs.map((l) => (
                      <li key={l.key} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0 text-sm">
                          <span className="text-muted">{l.fromHome ? tx("nav.home") : l.fromName}</span> → <span className="font-medium">{l.toName}</span>
                          {l.toTz && <span className="ml-1.5 text-xs text-muted">{tr("countries.essentials.zoneTime", { city: zoneCity(l.toTz) })}</span>}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <TransportChip mode={l.mode} note={l.note} owner={l.owner} toName={l.toName} />
                          <JetLagChip jetlag={l.jetlag} from={l.fromName} />
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {(hasLeft(country) || country.status === "visited" || closing.review?.completed_at) && <ClosingNotesCard review={closing.review} stayed={nights} available={closing.available} onEdit={() => setClosingOpen(true)} />}
              <CityVerdicts stops={climateStops} />
              {(totals.cap > 0 || totals.estimated > 0 || totals.spent > 0) && (
                <section className="card p-5" aria-label={tx("countries.tabs.budget")}>
                  <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => changeTab("budget")}>{tx("countries.detail.openBudget")}</Button>}>{tx("countries.tabs.budget")}</SectionTitle>
                  <div className="relative">
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-2" role="img" aria-label={totals.cap ? tr("countries.detail.budgetBarLabel", { spent: money(totals.spent), estimated: money(totals.estimated), cap: money(totals.cap) }) : tr("countries.detail.budgetBarLabelNoCap", { spent: money(totals.spent), estimated: money(totals.estimated) })}>
                      <span className={cn(bar.over ? "bg-danger" : "bg-visited")} style={{ width: `${bar.spent}%` }} />
                      <span className={cn(bar.over ? "bg-danger/45" : "bg-visited/40")} style={{ width: `${bar.estimated}%` }} />
                    </div>
                    {bar.cap !== null && <span className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${bar.cap}%` }} title={tx("countries.detail.budgetCap")} aria-hidden />}
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    {[
                      { label: tx("countries.detail.spent"), value: totals.spent },
                      { label: tx("countries.detail.estimated"), value: totals.estimated, danger: bar.over },
                      { label: tx("countries.detail.cap"), value: totals.cap },
                    ].map((n) => (
                      <div key={n.label}>
                        <dt className="text-xs text-muted">{n.label}</dt>
                        <dd className={cn("num font-semibold", n.danger && "text-danger")}>{n.label === "Cap" && !n.value ? tx("countries.detail.capNotSet") : money(n.value)}</dd>
                      </div>
                    ))}
                  </dl>
                  {bar.over && <p className="mt-2 text-xs font-medium text-danger">{tr("countries.detail.overCap", { amount: money(totals.estimated - totals.cap) })}</p>}
                </section>
              )}
              {food}
            </div>
            <section className="card min-w-0 p-5 lg:col-span-5">
              <SectionTitle>{tx("countries.detail.quickFacts")}</SectionTitle>
              <dl className="flex flex-col divide-y divide-border">
                {hourDiff !== null && (
                  <div className="flex items-start gap-3 py-3">
                    <Clock className="mt-0.5 size-4 shrink-0 text-accent" />
                    <dt className="w-28 shrink-0 text-sm text-muted">{tx("countries.detail.time")}</dt>
                    <dd className="num text-sm">{hourDiff === 0 ? tx("countries.detail.sameAsHome", { home: zones.homeName }) : tx("countries.detail.diffFromHome", { diff: formatHourDiff(hourDiff), home: zones.homeName })}</dd>
                  </div>
                )}
                {fx && (
                  <div className="flex items-start gap-3 py-3">
                    <Coins className="mt-0.5 size-4 shrink-0 text-accent" />
                    <dt className="w-28 shrink-0 text-sm text-muted">{tx("countries.detail.exchangeRate")}</dt>
                    <dd className="num text-sm">
                      1 {baseCurrency} {localAmount(1, fx.rate, fx.code)}
                      {fx.approximate && <span className="ml-1 text-xs text-muted">{tx("countries.detail.approximate")}</span>}
                    </dd>
                  </div>
                )}
                <div className="flex items-start gap-3 py-3">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
                  <dt className="w-28 shrink-0 text-sm text-muted">{tx("countries.tabs.entry")}</dt>
                  <dd className="flex flex-wrap gap-1.5 text-sm">
                    <button
                      type="button"
                      onClick={() => changeTab("entry")}
                      className={cn("inline-flex h-6 items-center rounded-full px-2 text-xs font-medium", badge.tone === "good" ? "bg-visited-soft" : badge.tone === "bad" ? "bg-danger-soft" : "bg-surface-2 text-muted")}
                    >
                      {badge.label}
                    </button>
                    {reverify && (
                      <button type="button" onClick={() => changeTab("entry")} className="inline-flex h-6 items-center rounded-full bg-planned-soft px-2 text-xs font-medium">
                        {tx("countries.detail.reverify")}
                      </button>
                    )}
                  </dd>
                </div>
                {facts1.bestSeason && (
                  <div className="flex items-start gap-3 py-3">
                    <Leaf className="mt-0.5 size-4 shrink-0 text-accent" />
                    <dt className="w-28 shrink-0 text-sm text-muted">{tx("countries.detail.bestSeason")}</dt>
                    <dd className="text-sm">{facts1.bestSeason}</dd>
                  </div>
                )}
                {facts.map((f) => (
                  <div key={f.label} className="flex items-start gap-3 py-3">
                    <f.icon className="mt-0.5 size-4 shrink-0 text-accent" />
                    <dt className="w-28 shrink-0 text-sm text-muted">{f.label}</dt>
                    <dd className="text-sm">{f.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-2 border-t border-border pt-3">
                <h3 className="mb-1 flex items-center gap-2 text-sm font-medium">
                  <NotebookPen className="size-4 text-accent" /> {tx("countries.tabs.notes")}
                </h3>
                <NotesPreview notes={notes} lines={3} onEdit={() => changeTab("notes")} />
              </div>
            </section>
          </div>
        </Panel>

        <Panel value="entry" open={open}>
          <EntryTab tripCountryId={country.id} arrive={country.arrive_date} depart={country.depart_date} {...entry} />
        </Panel>

        <Panel value="essentials" open={open}>
          <EssentialsTab code={country.code} countryId={country.id} override={infoOverride} notes={notes} onEditNotes={() => changeTab("notes")} zones={zones} />
        </Panel>

        <Panel value="cities" open={open}>
          <SectionTitle action={<Button size="sm" onClick={() => ws.openQuickAdd({ kind: "city", tripCountryId: country.id })}><Plus /> {tx("common.addCities")}</Button>}>
            {tr("units.cities", { count: cities.length })}
          </SectionTitle>
          {cities.length ? (
            <CitySortGrid cities={cities} places={places} days={days} />
          ) : (
            <EmptyState icon={Building2} title={tx("countries.detail.noCities")} description={tx("countries.detail.noCitiesHint")} action={<Button onClick={() => ws.openQuickAdd({ kind: "city", tripCountryId: country.id })}><Plus /> {tx("common.addCities")}</Button>} />
          )}
        </Panel>

        <Panel value="itinerary" open={open}>
          <ItineraryTab country={country} cities={cities} days={days} items={items} places={places} />
        </Panel>

        <Panel value="places" open={open}>
          <PlacesTab countryId={country.id} cities={cities} places={places} links={placeLinks} />
        </Panel>

        <Panel value="budget" open={open}>
          <BudgetTab country={country} cities={cities} expenses={expenses} baseCurrency={baseCurrency} legCosts={legCosts} fx={fx} focusCityId={budgetCity} />
        </Panel>

        <Panel value="memories" open={open}>
          <MemoriesTab countryId={country.id} memories={memories} cities={cities} />
        </Panel>

        <Panel value="documents" open={open}>
          <DocumentsTab tripId={country.trip_id} tripCountryId={country.id} slots={slots} documents={documents} passportId={passportId} passportIssue={passportIssue} />
        </Panel>

        <Panel value="notes" open={open}>
          <NotesEditor initial={notes} onSave={(v) => saveCountryNotes(country.id, v)} />
        </Panel>
      </div>
      {editOpen && (
        <CountryEditDialog
          open
          onOpenChange={setEditOpen}
          country={country}
          name={country.name}
          baseCurrency={baseCurrency}
          context={editContext}
          onSaved={(status) => {
            // Marking it visited is the moment of leaving, so that's when the notes get asked for.
            if (status === "visited" && country.status !== "visited" && closing.available && !closing.review?.completed_at) setClosingOpen(true);
          }}
        />
      )}
      {closingOpen && <ClosingNotesDialog country={country} review={closing.review} places={places} hotels={closing.hotels} onOpenChange={setClosingOpen} />}
      {shifting && <DateShiftDialog tripId={country.trip_id} initialCountryId={country.id} onOpenChange={setShifting} />}
    </PageTransition>
  );
}
