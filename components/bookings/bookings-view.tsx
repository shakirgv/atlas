"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, LayoutGrid, Plus, Rows3, Search, Ticket, X } from "lucide-react";
import { toast } from "sonner";
import { deleteBooking } from "@/actions/bookings";
import type { Booking, DocumentRow, DocumentType } from "@/lib/types";
import { baseCost, type BookingView } from "@/lib/booking-view";
import { duplicateDraft } from "@/lib/booking-actions";
import { BOOKING_GROUP_LABEL, BOOKING_GROUPS, bookingGroup, extrasOf, isCancelled, type BookingGroup, type Endpoint } from "@/lib/booking-model";
import type { Gap } from "@/lib/booking-gaps";
import { startUtc } from "@/lib/booking-time";
import { flightLegs, jetLagBadges } from "@/lib/jetlag-legs";
import { bookingSearchText, matchesBookingQuery } from "@/lib/booking-search";
import { fmtDate, todayIso } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

import { EmptyState } from "@/components/common/empty-state";
import { MigrationNotice } from "@/components/common/migration-notice";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import { BookingCard } from "./booking-card";
import { BookingsTable } from "./bookings-table";
import { GapsPanel } from "./gaps-panel";
import { TripStrip } from "./trip-strip";
import { CheckInNotifier, type CheckInWatch } from "./check-in-notifier";
import { BookingDialog, type BookingDraft } from "@/components/forms/booking-dialog";
import { DocumentPreview } from "@/components/documents/documents-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { FilterChip, Segmented, Switch } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";

export type DocOption = { id: string; title: string; type: string; hasFile: boolean };

export function BookingsView({
  views,
  documents,
  docRows,
  baseCurrency,
  plan,
  checkIns = [],
  missingTable,
  tabs,
  openBooking,
}: {
  /** Bookings | Flights, under the header (on /bookings only). */
  tabs?: React.ReactNode;
  /** A booking to open for editing on arrival (from a flight's "Open booking"). */
  openBooking?: string;
  views: BookingView[];
  /** The selected trip: its missing bookings and dates (none when "All trips" is selected). */
  plan?: { tripId: string; title: string; start: string; end: string; gaps: Gap[] } | null;
  checkIns?: CheckInWatch[];
  documents: DocOption[];
  /** Full rows, for the file viewer. */
  docRows: DocumentRow[];
  baseCurrency: string;
  missingTable: boolean;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  // "+5h east · plan ready" on the first flight of each journey with 2 h or more of time shift.
  const jetlagBadges = useMemo(() => {
    const zones = new Map(views.map((v) => [v.booking.id, v.zones]));
    return jetLagBadges(flightLegs(views.map((v) => v.booking), (b) => zones.get(b.id) ?? null));
  }, [views]);
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<{ booking: Booking | null; draft?: BookingDraft; attachmentIds?: string[]; zones?: BookingView["zones"] } | null>(() => {
    const v = openBooking ? views.find((x) => x.booking.id === openBooking) : null;
    return v ? { booking: v.booking, attachmentIds: v.attachments.map((a) => a.id), zones: v.zones } : null;
  });
  const edit = (v: BookingView) => setDialog({ booking: v.booking, attachmentIds: v.attachments.map((a) => a.id), zones: v.zones });
  const addFor = (gap: Gap) => setDialog({ booking: null, draft: gap.draft });
  const [filter, setFilter] = useState<"upcoming" | "past" | "all">("upcoming");
  const [showCancelled, setShowCancelled] = useState(false);
  const [group, setGroup] = useState<BookingGroup | "all">("all");
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  // Days start collapsed; the ones opened by hand are kept here. A search opens every day it finds.
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const toggleDay = (day: string) =>
    setOpened((o) => {
      const next = new Set(o);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  const [mode, setMode] = useViewMode();
  const [viewing, setViewing] = useState<{ view: BookingView; pick: boolean } | null>(null);
  const [, start] = useTransition();
  const today = todayIso();
  // One clock for every card, so chips agree; it ticks each minute for countdowns.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const cancelledCount = views.filter((v) => isCancelled(v.booking)).length;
  const inTime = useMemo(
    () => (v: BookingView) => {
      const d = (v.booking.end_at ?? v.booking.start_at ?? "").slice(0, 10);
      if (filter === "all" || !d) return true;
      return filter === "upcoming" ? d >= today : d < today;
    },
    [filter, today],
  );
  const searchText = useMemo(() => new Map(views.map((v) => [v.booking.id, bookingSearchText(v)])), [views]);
  // Counts follow the time filter, the cancelled toggle and the search, so each chip says what it would show.
  const counts = useMemo(() => {
    const c: Record<BookingGroup | "all", number> = { all: 0, transport: 0, stays: 0, tours: 0, other: 0 };
    for (const v of views) {
      if (!inTime(v) || (!showCancelled && isCancelled(v.booking))) continue;
      if (searching && !matchesBookingQuery(searchText.get(v.booking.id) ?? "", query)) continue;
      c.all++;
      c[bookingGroup(v.booking.type)]++;
    }
    return c;
  }, [views, inTime, showCancelled, searching, searchText, query]);
  const stations = useMemo(() => {
    const seen = new Map<string, { label: string; endpoint: Endpoint | null }>();
    for (const v of views) {
      if (!["train", "bus", "ferry", "car"].includes(v.booking.type)) continue;
      const d = extrasOf(v.booking).details;
      for (const [label, endpoint] of [
        [v.booking.from_label, d.from],
        [v.booking.to_label, d.to],
      ] as const)
        if (label && !seen.has(label)) seen.set(label, { label, endpoint: endpoint ?? null });
    }
    return [...seen.values()];
  }, [views]);
  const filtered = useMemo(
    () =>
      views
        .filter((v) => inTime(v) && (showCancelled || !isCancelled(v.booking)) && (group === "all" || bookingGroup(v.booking.type) === group))
        .filter((v) => !searching || matchesBookingQuery(searchText.get(v.booking.id) ?? "", query))
        .sort((a, b) => {
          const ta = startUtc(a.booking, a.zones.start)?.getTime() ?? Infinity;
          const tb = startUtc(b.booking, b.zones.start)?.getTime() ?? Infinity;
          return (ta - tb) * (filter === "past" ? -1 : 1);
        }),
    [views, filter, showCancelled, group, inTime, searching, searchText, query],
  );
  const groups = useMemo(() => {
    const m = new Map<string, BookingView[]>();
    for (const v of filtered) {
      const k = v.booking.start_at?.slice(0, 10) ?? "No date";
      m.set(k, [...(m.get(k) ?? []), v]);
    }
    return Array.from(m.entries());
  }, [filtered]);
  const total = useMemo(() => views.reduce((s, v) => s + (baseCost(v, baseCurrency) ?? 0), 0), [views, baseCurrency]);

  if (missingTable) {
    return (
      <PageTransition>
        <PageHeader eyebrow={tx("nav.groupPlan")} title={tx("common.bookings")} />
        {tabs}
        <MigrationNotice />
      </PageTransition>
    );
  }

  const live = views.length - cancelledCount;
  const openAttachments = (v: BookingView) => setViewing({ view: v, pick: v.attachments.length > 1 });
  const viewingDoc = viewing && !viewing.pick ? docRows.find((d) => d.id === viewing.view.attachments[0]?.id) : null;

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow={tx("nav.groupPlan")}
        title={tx("common.bookings")}
        description={views.length ? (total > 0 ? tr("bookings.subtitleCountWithTotal", { count: live, total: formatMoney(total, baseCurrency) }) : tr("bookings.subtitleCount", { count: live })) : tx("bookings.subtitle")}
        actions={
          <Button onClick={() => setDialog({ booking: null })}>
            <Plus /> {tx("common.addBooking")}
          </Button>
        }
      />
      {tabs}
      <CheckInNotifier flights={checkIns} />
      {plan ? (
        <div className="flex flex-col gap-3">
          {plan.start && plan.end ? <TripStrip start={plan.start} end={plan.end} views={views.filter((v) => v.booking.trip_id === plan.tripId)} gaps={plan.gaps} today={today} onGap={addFor} onOpen={edit} /> : null}
          <GapsPanel gaps={plan.gaps} onAdd={addFor} />
        </div>
      ) : null}
      {!views.length ? (
        <EmptyState icon={Ticket} title={tx("bookings.emptyTitle")} description={tx("bookings.emptyDescription")} action={<Button onClick={() => setDialog({ booking: null })}><Plus /> {tx("bookings.emptyAction")}</Button>} />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder={tx("bookings.search.placeholder")}
                aria-label={tx("bookings.search.label")}
                className="ps-9 pe-9"
              />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label={tx("bookings.search.clear")} className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-ink/5 hover:text-ink [&_svg]:size-4">
                  <X />
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tx("bookings.form.bookingType")}>
              {(["all", ...BOOKING_GROUPS] as const).map((g) => (
                <FilterChip key={g} active={group === g} onClick={() => setGroup(g)}>
                  {g === "all" ? tx("common.all") : BOOKING_GROUP_LABEL[g]}
                  <span className={cn("num text-xs", group === g ? "text-bg/70" : "text-muted")}>{counts[g]}</span>
                </FilterChip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-2" role="group" aria-label={tr("bookings.timeFilter.label")}>
                {(["upcoming", "past", "all"] as const).map((f) => (
                  <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                    {f === "all" ? tr("common.all") : tr(`bookings.timeFilter.${f}`)}
                  </FilterChip>
                ))}
              </div>
              {cancelledCount ? (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <Switch checked={showCancelled} onCheckedChange={setShowCancelled} aria-label={tx("bookings.showCancelled")} />
                  {tx("bookings.bookingsView.showCancelled", { cancelledCount })}
                </label>
              ) : null}
              <Segmented
                className="ms-auto"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "cards", label: tx("common.viewCards"), icon: <LayoutGrid /> },
                  { value: "table", label: tx("common.viewTable"), icon: <Rows3 /> },
                ]}
              />
            </div>
          </div>
          {!filtered.length ? (
            searching ? (
              <EmptyState compact icon={Search} title={tx("bookings.search.noMatch", { query: query.trim() })} description={tx("bookings.search.noMatchHint")} />
            ) : (
              <EmptyState compact icon={Ticket} title={`No ${filter === "all" ? "" : `${filter} `}bookings`} />
            )
          ) : mode === "table" ? (
            <BookingsTable views={filtered} baseCurrency={baseCurrency} onOpen={edit} onAttachments={openAttachments} />
          ) : (
            <div className="flex flex-col gap-3">
              {!searching && groups.length > 1 ? (
                <div className="flex justify-end">
                  {groups.every(([day]) => opened.has(day)) ? (
                    <Button variant="ghost" size="sm" onClick={() => setOpened(new Set())}>
                      <ChevronsDownUp /> {tx("common.collapseAll")}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setOpened(new Set(groups.map(([day]) => day)))}>
                      <ChevronsUpDown /> {tx("common.expandAll")}
                    </Button>
                  )}
                </div>
              ) : null}
              {groups.map(([day, list]) => {
                const open = searching || opened.has(day);
                const panel = `bookings-day-${day.replace(/\W/g, "")}`;
                return (
                <section key={day} aria-label={day === "No date" ? tr("common.noDate") : fmtDate(day, "EEEE, dd MMM yyyy")} className="rounded-2xl border border-border bg-surface/50">
                  <h2>
                    <button
                      type="button"
                      onClick={() => toggleDay(day)}
                      disabled={searching}
                      aria-expanded={open}
                      aria-controls={panel}
                      className="flex w-full min-w-0 items-center gap-3 rounded-2xl px-4 py-3 text-start disabled:cursor-default"
                    >
                      <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", !open && "-rotate-90")} aria-hidden />
                      <span className="shrink-0 text-lg font-semibold">{day === "No date" ? tr("common.noDate") : fmtDate(day, "EEEE, dd MMM yyyy")}</span>
                      {day === today && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{tx("common.todayBadge")}</span>}
                      <span className="num shrink-0 font-sans text-sm font-normal text-muted">{tr("units.bookings", { count: list.length })}</span>
                      {!open ? <span className="hidden min-w-0 truncate font-sans text-sm font-normal text-muted sm:block">{list.map((v) => v.booking.title).join(" · ")}</span> : null}
                    </button>
                  </h2>
                  {open ? (
                  <div id={panel}>
                  <Stagger className="grid gap-3 px-3 pb-3 md:grid-cols-2 *:min-w-0">
                    {list.map((v) => (
                      <StaggerItem key={v.booking.id}>
                        <BookingCard
                          view={v}
                          now={now}
                          jetlag={jetlagBadges.get(v.booking.id)}
                          baseCurrency={baseCurrency}
                          onEdit={() => edit(v)}
                          onDuplicate={() => setDialog({ booking: null, draft: duplicateDraft(v.booking) })}
                          onAttachments={() => openAttachments(v)}
                          onDelete={async () => {
                            if (!(await confirm({ title: tx("bookings.deleteTitle", { title: v.booking.title }), confirmLabel: tx("bookings.deleteAction") }))) return;
                            start(async () => {
                              const res = await deleteBooking(v.booking.id);
                              if (!res.ok) toast.error(res.error);
                              else toast.success(tx("bookings.deleted"));
                            });
                          }}
                        />
                      </StaggerItem>
                    ))}
                  </Stagger>
                  </div>
                  ) : null}
                </section>
                );
              })}
            </div>
          )}
        </>
      )}
      {viewing?.pick ? (
        <AttachmentPicker view={viewing.view} onPick={(id) => setViewing({ view: { ...viewing.view, attachments: viewing.view.attachments.filter((a) => a.id === id) }, pick: false })} onClose={() => setViewing(null)} />
      ) : null}
      {viewingDoc ? <DocumentPreview key={viewingDoc.id} doc={viewingDoc} vault={ws.vault} onClose={() => setViewing(null)} /> : null}
      {dialog && <BookingDialog open onOpenChange={(o) => !o && setDialog(null)} booking={dialog.booking} draft={dialog.draft} documents={documents} attachmentIds={dialog.attachmentIds} zones={dialog.zones} stations={stations} />}
    </PageTransition>
  );
}

/** Several attachments: pick which one to open. */
function AttachmentPicker({ view, onPick, onClose }: { view: BookingView; onPick: (id: string) => void; onClose: () => void }) {
  const t = useTranslations();
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={t("bookings.form.attachments")} description={view.booking.title}>
      <ul className="flex flex-col gap-1 pb-2">
        {view.attachments.map((a) => {
          const Icon = (DOCUMENT_TYPE_META[a.type as DocumentType] ?? DOCUMENT_TYPE_META.other).icon;
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onPick(a.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm hover:bg-surface-2">
                <Icon className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1 truncate font-medium">{a.title}</span>
                {!a.hasFile ? <span className="text-xs text-muted">{t("bookings.noFile")}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </ResponsiveDialog>
  );
}

const VIEW_KEY = "atlas.bookings-view";
const viewListeners = new Set<() => void>();

/** Cards or table, remembered in this browser. */
function useViewMode(): ["cards" | "table", (m: "cards" | "table") => void] {
  const mode = useSyncExternalStore(
    (cb) => {
      viewListeners.add(cb);
      return () => viewListeners.delete(cb);
    },
    () => (localStorage.getItem(VIEW_KEY) === "table" ? "table" : "cards"),
    () => "cards" as const,
  );
  return [
    mode,
    (m) => {
      localStorage.setItem(VIEW_KEY, m);
      viewListeners.forEach((l) => l());
    },
  ];
}
