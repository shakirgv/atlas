"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Archive, CircleCheck, CircleDashed, Download, ExternalLink, FileText, HardDriveDownload, History, Loader2, Lock, MoreHorizontal, Paperclip, Pencil, Plus, RefreshCw, Search, ShieldCheck, Siren, Stamp, Trash2, TriangleAlert, Upload, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { deleteDocument, getDocumentUrl } from "@/actions/documents";
import type { DocWarning } from "@/lib/document-warnings";
import { expiryBucket, filterDocuments, groupDocuments, NO_FILTERS, versionsOf, type DocFilters, type DocGroupBy, type DocLinks, type ExpiryFilter } from "@/lib/document-list";
import { documentValidity, type Validity } from "@/lib/document-types";
import { needsAttention, type EntryRow } from "@/lib/entry";
import { isDocumentLocked, VAULT_LOCKED, type VaultState } from "@/lib/vault-mask";
import { VaultGate } from "@/components/vault/pin-pad";
import { DOCUMENT_TYPES, normalizeDocumentType, type DocumentRow, type DocumentType } from "@/lib/types";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { fmtDate, fmtRange } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { useSectionParam } from "@/components/common/embedded";
import { PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import { DocumentDialog, type DocumentPreset } from "@/components/forms/document-dialog";
import { EntryTable } from "@/components/entry/entry-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterChip, Switch } from "@/components/ui/misc";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace";
import { WarningBanners } from "./warning-banners";
import { DocumentHistory } from "./document-history";
import { EmergencyDialog } from "./emergency-dialog";
import { OfflineCopyDialog, useOfflineIds } from "./offline-copy";
import { WatermarkDialog } from "./watermark-dialog";

function fmtSize(n: number | null) {
  if (!n) return "";
  return n > 1024 * 1024 ? tr("units.megabytes", { value: (n / 1024 / 1024).toFixed(1) }) : tr("units.kilobytes", { value: Math.ceil(n / 1024) });
}

/** A document's file in a dialog: image or PDF inline, else a download. Also opened from a booking's attachments. */
export function DocumentPreview({
  doc,
  vault,
  onClose,
  versions = [],
  onOpenVersion,
}: {
  doc: DocumentRow;
  vault: VaultState;
  onClose: () => void;
  /** Older versions, newest first; each opens under the same PIN rules as any document. */
  versions?: DocumentRow[];
  onOpenVersion?: (id: string) => void;
}) {
  const t = useTranslations();
  const [state, setState] = useState<{ url: string; mime: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The server has the last word: after a timeout this page still thinks it's open until a link is refused.
  const [refused, setRefused] = useState(false);
  const locked = isDocumentLocked(doc, vault) || refused;
  const [downloading, start] = useTransition();
  const [tool, setTool] = useState<"watermark" | "offline" | null>(null);
  const meta = DOCUMENT_TYPE_META[doc.type as DocumentType] ?? DOCUMENT_TYPE_META.other;

  useEffect(() => {
    if (!doc.file_path || locked) return;
    let alive = true;
    void getDocumentUrl(doc.id).then((res) => {
      if (!alive) return;
      if (res.ok) setState({ url: res.data.url, mime: res.data.mime });
      else if (res.error === VAULT_LOCKED) setRefused(true);
      else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [doc.id, doc.file_path, locked]);

  const download = () =>
    start(async () => {
      const res = await getDocumentUrl(doc.id, true);
      if (!res.ok) {
        if (res.error === VAULT_LOCKED) return void setRefused(true);
        return void toast.error(res.error);
      }
      window.location.href = res.data.url;
    });

  const isImage = state?.mime && /^image\/(jpeg|png|webp|gif)/.test(state.mime);
  const isPdf = state?.mime === "application/pdf";

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={doc.title}
      description={[meta.label, doc.reference_no, doc.expiry_date ? tr("documents.expiresOn", { date: fmtDate(doc.expiry_date) }) : null].filter(Boolean).join(" · ")}
      className="max-w-4xl"
      footer={
        doc.file_path && !locked ? (
          <>
            <Button variant="ghost" onClick={() => setTool("offline")}>
              <HardDriveDownload /> {t("documents.offline.save")}
            </Button>
            <Button variant="ghost" onClick={() => setTool("watermark")}>
              <Stamp /> {t("documents.watermark.action")}
            </Button>
            {state && (
              <Button variant="secondary" asChild>
                <a href={state.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> {t("documents.openNewTab")}
                </a>
              </Button>
            )}
            <Button onClick={download} disabled={downloading}>
              {downloading ? <Loader2 className="animate-spin" /> : <Download />} {t("common.download")}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="pb-2">
        {locked ? (
          <VaultGate length={vault.pinLength} lockedUntil={vault.lockedUntil} onUnlocked={() => setRefused(false)} />
        ) : !doc.file_path ? (
          <div className="flex flex-col items-center gap-2 rounded-xl bg-surface-2 px-6 py-12 text-center text-sm text-muted">
            <Paperclip className="size-6 text-accent" />
            {t("documents.noFileAttached")}
          </div>
        ) : error ? (
          <p className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}</p>
        ) : !state ? (
          <div className="grid h-80 place-items-center">
            <Loader2 className="size-6 animate-spin text-muted" />
          </div>
        ) : isImage ? (
          <img src={state.url} alt={doc.title} className="mx-auto max-h-[65vh] rounded-xl object-contain" />
        ) : isPdf ? (
          <iframe src={state.url} title={doc.title} className="h-[65vh] w-full rounded-xl border border-border bg-white" />
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-xl bg-surface-2 px-6 py-12 text-center text-sm text-muted">
            <FileText className="size-6 text-accent" />
            {t("documents.documentsView.cantPreviewedHereDownloadOpen", { file_name: doc.file_name ?? "" })}
          </div>
        )}
        {!locked && doc.notes && <p className="mt-4 whitespace-pre-wrap text-sm text-muted">{doc.notes}</p>}
        {doc.archived_at && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface-2 p-3 text-sm text-muted">
            <Archive className="size-4 shrink-0" /> {tr("documents.replace.archivedNotice", { date: fmtDate(doc.archived_at) })}
            {doc.replaced_by && onOpenVersion && (
              <Button variant="link" size="sm" onClick={() => onOpenVersion(doc.replaced_by!)}>
                {t("documents.replace.openCurrent")}
              </Button>
            )}
          </p>
        )}
        {versions.length > 0 && (
          <section aria-label={tr("documents.replace.versions")} className="mt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <History className="size-4 text-accent" /> {t("documents.replace.versions")}
            </h3>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {versions.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => onOpenVersion?.(v.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-ink/5">
                    <span className="truncate">{v.title}</span>
                    <span className="shrink-0 text-xs text-muted">{v.archived_at ? t("documents.replace.replacedOn", { date: fmtDate(v.archived_at) }) : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!locked && <DocumentHistory docId={doc.id} />}
        {!locked && <p className="mt-3 text-xs text-muted">{t("documents.linksExpire")}</p>}
      </div>
      {tool === "watermark" && <WatermarkDialog doc={doc} onOpenChange={(o) => !o && setTool(null)} onLocked={() => (setTool(null), setRefused(true))} />}
      {tool === "offline" && <OfflineCopyDialog doc={doc} onOpenChange={(o) => !o && setTool(null)} onLocked={() => (setTool(null), setRefused(true))} />}
    </ResponsiveDialog>
  );
}

export type { DocLinks } from "@/lib/document-list";

export type TripSlot = {
  key: string;
  label: string;
  type: DocumentType;
  docId: string | null;
  docTitle: string | null;
  done: boolean;
  warning: string | null;
  /** Empty for slots every stop shares, such as the passport. */
  country: { id: string; name: string; flag: string } | null;
};
export type TripSlots = { tripId: string; title: string; start: string | null; end: string | null; slots: TripSlot[] };

type TripLite = { id: string; title: string; dream: boolean; start: string | null; end: string | null };
type CountryLite = { id: string; name: string; flag: string; tripId: string };

const ALL = "all";
const GROUPS: { value: DocGroupBy; label: string }[] = [
  { value: "type", get label() { return tr("documents.list.groupByType"); } },
  { value: "trip", get label() { return tr("documents.list.groupByTrip"); } },
  { value: "country", get label() { return tr("documents.list.groupByCountry"); } },
];
const EXPIRY: { value: ExpiryFilter; label: string }[] = [
  { value: "all", get label() { return tr("documents.list.anyExpiry"); } },
  { value: "expired", get label() { return tr("documents.list.expired"); } },
  { value: "soon", get label() { return tr("documents.list.expiresSoon"); } },
  { value: "valid", get label() { return tr("documents.list.validLong"); } },
];
const VALIDITY_TONE: Record<Validity["level"], string> = {
  good: "bg-visited-soft text-ink",
  warning: "bg-planned-soft text-[#8a5a10] dark:text-planned",
  danger: "bg-danger-soft text-danger",
  none: "text-muted",
};

export function DocumentsView({
  documents,
  vault,
  warnings,
  trips,
  countries,
  links,
  tripSlots,
  openId,
  initialTab,
  entryRows,
  entryDefaultTrip,
  passportCountry,
  suggestionsOn,
  showTrip,
  today,
}: {
  documents: DocumentRow[];
  vault: VaultState;
  warnings: DocWarning[];
  trips: TripLite[];
  countries: CountryLite[];
  links: DocLinks;
  tripSlots: TripSlots[];
  openId: string | null;
  initialTab: "documents" | "entry";
  entryRows: EntryRow[];
  entryDefaultTrip: string | null;
  passportCountry: string | null;
  suggestionsOn: boolean;
  showTrip: boolean;
  today: string;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const tabParam = useSectionParam();
  const confirm = useConfirm();
  const [filters, setFilters] = useState<DocFilters>(NO_FILTERS);
  const [groupBy, setGroupBy] = useState<DocGroupBy>("type");
  const [editing, setEditing] = useState<DocumentRow | null>(null);
  const [replacing, setReplacing] = useState<DocumentRow | null>(null);
  const [uploading, setUploading] = useState<DocumentPreset | null>(null);
  const [offlineFor, setOfflineFor] = useState<DocumentRow | null>(null);
  const [emergency, setEmergency] = useState(false);
  const offlineIds = useOfflineIds();
  const [, start] = useTransition();
  const set = <K extends keyof DocFilters>(k: K, v: DocFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const open = documents.find((d) => d.id === openId) ?? null;
  // Keeps the rest of the address, such as the trip's tab.
  const setOpen = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("open", id);
    else url.searchParams.delete("open");
    router.push(`${pathname}${url.search}`, { scroll: false });
  };

  const live = useMemo(() => documents.filter((d) => !d.archived_at), [documents]);
  const archivedCount = documents.length - live.length;
  const filtered = useMemo(() => filterDocuments(documents, filters, { today, links }), [documents, filters, today, links]);
  const typeLabel = (t: DocumentType) => DOCUMENT_TYPE_META[t].label;
  const groups = useMemo(
    () => groupDocuments(filtered, groupBy, { links, trips, countries, typeLabel: (t) => DOCUMENT_TYPE_META[t].label }),
    [filtered, groupBy, links, trips, countries],
  );
  const expiring = live.filter((d) => expiryBucket(d.expiry_date, today) === "soon").length;
  // Dream trips are hidden on the tab by default, so they don't count here either.
  const entryProblems = entryRows.filter((r) => !r.dream && (!entryDefaultTrip || r.tripId === entryDefaultTrip) && needsAttention(r)).length;
  const changeTab = (v: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(tabParam, v);
    window.history.replaceState(null, "", url);
  };

  const typesPresent = DOCUMENT_TYPES.filter((t) => live.some((d) => normalizeDocumentType(d.type) === t));
  const typeOptions = [{ value: ALL, label: tx("documents.list.allTypes") }, ...typesPresent.map((t) => ({ value: t, label: typeLabel(t) }))];
  const tripOptions = [{ value: ALL, label: tx("documents.list.allTrips") }, ...trips.map((t) => ({ value: t.id, label: t.dream ? tx("documents.list.dreamTrip", { title: t.title }) : t.title }))];
  const countryOptions = [
    { value: ALL, label: tx("documents.list.allCountries") },
    ...countries.filter((c) => filters.tripId === ALL || c.tripId === filters.tripId).map((c) => ({ value: c.id, label: c.name, prefix: c.flag })),
  ];
  const filtering = JSON.stringify(filters) !== JSON.stringify({ ...NO_FILTERS, archived: filters.archived });

  const remove = async (d: DocumentRow) => {
    if (isDocumentLocked(d, vault)) return setOpen(d.id);
    if (!(await confirm({ title: tx("documents.deleteTitle", { title: d.title }), description: tx("documents.deleteBody"), confirmLabel: tx("documents.deleteAction") }))) return;
    start(async () => {
      const res = await deleteDocument(d.id);
      if (!res.ok) toast.error(res.error);
      else toast.success(tx("documents.deleted"));
    });
  };

  const card = (d: DocumentRow) => (
    <DocumentCard
      key={d.id}
      doc={d}
      vault={vault}
      today={today}
      trips={trips}
      country={countries.find((c) => c.id === d.trip_country_id) ?? null}
      link={links[d.id]}
      onOpen={() => setOpen(d.id)}
      onEdit={() => setEditing(d)}
      onReplace={() => setReplacing(d)}
      onDelete={() => void remove(d)}
      offline={offlineIds.has(d.id)}
      onSaveOffline={() => (isDocumentLocked(d, vault) ? setOpen(d.id) : setOfflineFor(d))}
    />
  );

  // "By trip": required slots first, then the trip's other documents.
  const slotTrips = groupBy === "trip" && !filters.archived ? tripSlots.filter((t) => filters.tripId === ALL || t.tripId === filters.tripId) : [];
  const slotTripIds = new Set(slotTrips.map((t) => t.tripId));

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow={tx("nav.groupTrack")}
        title={tx("documents.emergency.documents")}
        description={live.length ? (expiring ? tr("documents.subtitleExpiring", { count: live.length, expiring }) : tr("documents.subtitleCount", { count: live.length })) : tx("documents.subtitle")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEmergency(true)}>
              <Siren /> {tx("documents.emergency.open")}
            </Button>
            <Button onClick={() => ws.openQuickAdd("document")}>
              <Plus /> {tx("documents.uploadDocument")}
            </Button>
          </>
        }
      />
      <WarningBanners warnings={warnings} />
      <Tabs defaultValue={initialTab} onValueChange={changeTab}>
        <TabsList aria-label={tx("documents.sections")}>
          <TabsTrigger value="documents">
            <FileText /> {tx("documents.allDocuments")}
          </TabsTrigger>
          <TabsTrigger value="entry">
            <ShieldCheck /> {tx("documents.visasEntry")}
            {entryProblems > 0 && <span className="num rounded-full bg-danger-soft px-1.5 text-xs text-ink">{entryProblems}</span>}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="entry">
          <EntryTable rows={entryRows} trips={trips} defaultTrip={entryDefaultTrip} showTrip={showTrip} passportCountry={passportCountry} suggestionsOn={suggestionsOn} />
        </TabsContent>
        <TabsContent value="documents" className="flex flex-col gap-6">
          {!documents.length ? (
            <EmptyState icon={FileText} title={tx("documents.emptyTitle")} description={tx("documents.emptyDescription")} action={<Button onClick={() => ws.openQuickAdd("document")}><Plus /> {tx("documents.emptyAction")}</Button>} />
          ) : (
            <>
              <div className="flex flex-col gap-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <label className="relative sm:col-span-2 lg:col-span-1 xl:col-span-2">
                    <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                    <Input value={filters.query} onChange={(e) => set("query", e.target.value)} placeholder={tx("documents.list.searchPlaceholder")} aria-label={tx("documents.list.searchLabel")} className="ps-9" />
                  </label>
                  <Combobox value={groupBy} onChange={(v) => setGroupBy(v as DocGroupBy)} options={GROUPS} placeholder={tx("documents.list.groupBy")} searchPlaceholder={tx("documents.list.groupBy")} emptyText={tx("documents.list.noSuchGrouping")} aria-label={tx("documents.list.groupBy")} />
                  <Combobox value={filters.type} onChange={(v) => set("type", v as DocFilters["type"])} options={typeOptions} placeholder={tx("documents.list.allTypes")} searchPlaceholder={tx("documents.form.searchTypes")} emptyText={tx("documents.form.noSuchType")} aria-label={tx("common.type")} />
                  <Combobox value={filters.tripId} onChange={(v) => setFilters((f) => ({ ...f, tripId: v, countryId: ALL }))} options={tripOptions} placeholder={tx("documents.list.allTrips")} searchPlaceholder={tx("documents.form.searchTrips")} emptyText={tx("documents.form.noSuchTrip")} aria-label={tx("documents.form.trip")} />
                  <Combobox value={filters.countryId} onChange={(v) => set("countryId", v)} options={countryOptions} placeholder={tx("documents.list.allCountries")} searchPlaceholder={tx("documents.form.searchCountries")} emptyText={tx("documents.form.noSuchCountry")} aria-label={tx("documents.form.country")} />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label={tx("documents.list.expiryFilter")}>
                    {EXPIRY.map((e) => (
                      <FilterChip key={e.value} active={filters.expiry === e.value} onClick={() => set("expiry", e.value)}>
                        {e.label}
                      </FilterChip>
                    ))}
                  </div>
                  <label className="flex items-center gap-2">
                    <Switch checked={filters.sensitiveOnly} onCheckedChange={(v) => set("sensitiveOnly", v)} aria-label={tx("documents.list.sensitiveOnly")} /> {tx("documents.list.sensitiveOnly")}
                  </label>
                  {archivedCount > 0 && (
                    <label className="flex items-center gap-2">
                      <Switch checked={filters.archived} onCheckedChange={(v) => set("archived", v)} aria-label={tx("documents.list.archived")} /> {tx("documents.list.archived")} <span className="num text-xs opacity-60">{archivedCount}</span>
                    </label>
                  )}
                  {filtering && (
                    <Button variant="link" size="sm" onClick={() => setFilters({ ...NO_FILTERS, archived: filters.archived })}>
                      {tx("documents.list.clearFilters")}
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-8">
                {slotTrips.map((t) => {
                  const inSlots = new Set(t.slots.map((s) => s.docId).filter(Boolean));
                  const others = (groups.find((g) => g.key === t.tripId)?.docs ?? []).filter((d) => !inSlots.has(d.id));
                  return (
                    <TripSlotsSection key={t.tripId} trip={t} onOpen={setOpen} onUpload={setUploading}>
                      {others.length > 0 && (
                        <>
                          <h3 className="mt-2 text-sm font-semibold text-muted">{tx("documents.list.otherForTrip")}</h3>
                          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{others.map((d) => <StaggerItem key={d.id}>{card(d)}</StaggerItem>)}</Stagger>
                        </>
                      )}
                    </TripSlotsSection>
                  );
                })}
                {groups
                  .filter((g) => !slotTripIds.has(g.key))
                  .map((g) => {
                    const Icon = groupBy === "type" ? DOCUMENT_TYPE_META[g.key as DocumentType]?.icon : null;
                    return (
                      <section key={g.key} aria-label={g.label}>
                        <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
                          {Icon && <Icon className="size-5 text-accent" />} {g.label} <span className="num text-sm font-normal text-muted">{g.docs.length}</span>
                        </h2>
                        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{g.docs.map((d) => <StaggerItem key={d.id}>{card(d)}</StaggerItem>)}</Stagger>
                      </section>
                    );
                  })}
                {!groups.length && !slotTrips.length && (
                  <p className="rounded-2xl bg-surface-2 p-6 text-center text-sm text-muted">{filters.archived ? tx("documents.list.noArchivedMatch") : tx("documents.list.noMatch")}</p>
                )}
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
      {open && <DocumentPreview key={open.id} doc={open} vault={vault} onClose={() => setOpen(null)} versions={versionsOf(open, documents)} onOpenVersion={setOpen} />}
      {editing && <DocumentDialog open onOpenChange={(o) => !o && setEditing(null)} document={editing} />}
      {replacing && <DocumentDialog open onOpenChange={(o) => !o && setReplacing(null)} replaces={replacing} />}
      {uploading && <DocumentDialog open onOpenChange={(o) => !o && setUploading(null)} preset={uploading} />}
      {offlineFor && <OfflineCopyDialog doc={offlineFor} onOpenChange={(o) => !o && setOfflineFor(null)} onLocked={() => (setOpen(offlineFor.id), setOfflineFor(null))} />}
      {emergency && <EmergencyDialog documents={documents} vault={vault} onOpenChange={setEmergency} />}
    </PageTransition>
  );
}

function TripSlotsSection({ trip, onOpen, onUpload, children }: { trip: TripSlots; onOpen: (id: string) => void; onUpload: (p: DocumentPreset) => void; children?: React.ReactNode }) {
  const t = useTranslations();
  const ready = trip.slots.filter((s) => s.done).length;
  return (
    <section aria-label={trip.title} className="flex flex-col gap-3">
      <h2 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl font-semibold">
        {trip.title}
        <span className="text-sm font-normal text-muted">{[fmtRange(trip.start, trip.end), `${ready} of ${trip.slots.length} ready`].filter(Boolean).join(" · ")}</span>
      </h2>
      <ul className="card flex flex-col divide-y divide-border">
        {trip.slots.map((s) => {
          const m = DOCUMENT_TYPE_META[s.type] ?? DOCUMENT_TYPE_META.other;
          return (
            <li key={s.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              {s.done ? <CircleCheck className="size-4 shrink-0 text-visited" aria-label={t("documents.list.slotReady")} /> : <CircleDashed className="size-4 shrink-0 text-muted" aria-label={t("documents.list.slotMissing")} />}
              <m.icon className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{s.label}</span>
                {s.country && <span className="text-muted"> · {s.country.flag} {s.country.name}</span>}
                {s.warning && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-danger">
                    <TriangleAlert className="size-3.5" /> {s.warning}
                  </span>
                )}
              </span>
              {s.docId ? (
                <Button variant="ghost" size="sm" onClick={() => onOpen(s.docId!)}>
                  <FileText /> <span className="max-w-48 truncate">{s.docTitle}</span>
                </Button>
              ) : (
                <Button variant="soft" size="sm" onClick={() => onUpload({ type: s.type, title: s.label, tripId: trip.tripId, tripCountryId: s.country?.id })}>
                  <Upload /> {t("documents.list.upload")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

function DocumentCard({
  doc: d,
  vault,
  today,
  trips,
  country,
  link,
  onOpen,
  onEdit,
  onReplace,
  onDelete,
  offline,
  onSaveOffline,
}: {
  doc: DocumentRow;
  vault: VaultState;
  today: string;
  trips: TripLite[];
  country: CountryLite | null;
  link: DocLinks[string] | undefined;
  onOpen: () => void;
  onEdit: () => void;
  onReplace: () => void;
  onDelete: () => void;
  offline: boolean;
  onSaveOffline: () => void;
}) {
  const tx = useTranslations();
  const m = DOCUMENT_TYPE_META[normalizeDocumentType(d.type)];
  const docLocked = isDocumentLocked(d, vault);
  const validity = documentValidity(d, today);
  const tripChips = (link?.tripIds ?? []).map((id) => trips.find((t) => t.id === id)).filter((t): t is TripLite => Boolean(t));
  const bookings = link?.bookingIds.length ?? 0;
  const facts = [d.file_path ? fmtSize(d.size_bytes) || tr("documents.card.file") : tr("documents.card.noFile"), d.page_count ? tr("units.pages", { count: d.page_count }) : null, bookings ? tr("documents.card.usedByBookings", { count: bookings }) : null].filter(Boolean).join(" · ");
  return (
    <div className={cn("card card-hover relative flex h-full flex-col gap-3 p-5", validity.level === "danger" && !d.archived_at && "border-danger/40", validity.level === "warning" && !d.archived_at && "border-planned/50", d.archived_at && "opacity-80")}>
      <button type="button" onClick={onOpen} className="absolute inset-0 rounded-[16px]" aria-label={tx("common.openNamed", { name: d.title })} />
      <div className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft">
          <m.icon className="size-6 text-accent" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 font-display text-lg font-semibold">
            <span className="truncate">{d.title}</span>
            {docLocked && (
              <>
                <Lock className="size-3.5 shrink-0 text-accent" />
                <span className="sr-only">{tx("documents.locked")}</span>
              </>
            )}
          </h3>
          <p className="truncate text-xs text-muted">{[d.reference_no, country ? `${country.flag} ${country.name}` : null].filter(Boolean).join(" · ") || m.label}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger className="relative z-10 grid size-9 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={tx("documents.actions")}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => (docLocked ? onOpen() : onEdit())}>
              {docLocked ? <Lock /> : <Pencil />} {docLocked ? tx("documents.unlockToEdit") : tx("documents.editReplace")}
            </DropdownMenuItem>
            {!d.archived_at && (
              <DropdownMenuItem onSelect={() => (docLocked ? onOpen() : onReplace())}>
                <RefreshCw /> {tx("documents.replace.action")}
              </DropdownMenuItem>
            )}
            {d.file_path && (
              <DropdownMenuItem onSelect={onSaveOffline}>
                <HardDriveDownload /> {offline ? tx("documents.offline.updateCopy") : tx("documents.offline.saveCopy")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={onDelete}>
              <Trash2 /> {tx("common.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {tripChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tripChips.slice(0, 2).map((t) => (
            <span key={t.id} className={cn("max-w-full truncate rounded-full px-2 py-0.5 text-xs", t.dream ? "bg-surface-2 text-muted" : "bg-accent-soft text-ink")}>
              {t.title}
            </span>
          ))}
          {tripChips.length > 2 && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">+{tripChips.length - 2}</span>}
        </div>
      )}
      <div className="mt-auto flex flex-col gap-1.5">
        {d.archived_at ? (
          <span className="flex items-center gap-1 text-xs text-muted">
            <Archive className="size-3.5" /> {tr("documents.card.archivedOn", { date: fmtDate(d.archived_at) })}
          </span>
        ) : validity.text ? (
          <span className={cn("w-fit rounded-full px-2 py-0.5 text-xs font-medium", VALIDITY_TONE[validity.level])}>{validity.text}</span>
        ) : null}
        <span className="flex items-center gap-1 text-xs text-muted">
          <Paperclip className="size-3.5" /> {facts}
          {offline && (
            <span className="ms-auto inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-ink" title={tx("documents.offline.badgeTitle")}>
              <WifiOff className="size-3" /> {tx("documents.offline.badge")}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
