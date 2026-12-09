"use client";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { LayoutGrid, Plus, Rows3, Ticket } from "lucide-react";
import { toast } from "sonner";
import { deleteBooking } from "@/actions/bookings";
import type { Booking, DocumentRow, DocumentType } from "@/lib/types";
import { baseCost, type BookingView } from "@/lib/booking-view";
import { duplicateDraft } from "@/lib/booking-actions";
import { BOOKING_GROUP_LABEL, BOOKING_GROUPS, bookingGroup, extrasOf, isCancelled, type BookingGroup, type Endpoint } from "@/lib/booking-model";
import type { Gap } from "@/lib/booking-gaps";
import { startUtc } from "@/lib/booking-time";
import { fmtDate, todayIso } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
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
}: {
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
  const ws = useWorkspace();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<{ booking: Booking | null; draft?: BookingDraft; attachmentIds?: string[]; zones?: BookingView["zones"] } | null>(null);
  const edit = (v: BookingView) => setDialog({ booking: v.booking, attachmentIds: v.attachments.map((a) => a.id), zones: v.zones });
  const addFor = (gap: Gap) => setDialog({ booking: null, draft: gap.draft });
  const [filter, setFilter] = useState<"upcoming" | "past" | "all">("upcoming");
  const [showCancelled, setShowCancelled] = useState(false);
  const [group, setGroup] = useState<BookingGroup | "all">("all");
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
  // Counts follow the time filter and the cancelled toggle, so each chip says what it would show.
  const counts = useMemo(() => {
    const c: Record<BookingGroup | "all", number> = { all: 0, transport: 0, stays: 0, tours: 0, other: 0 };
    for (const v of views) {
      if (!inTime(v) || (!showCancelled && isCancelled(v.booking))) continue;
      c.all++;
      c[bookingGroup(v.booking.type)]++;
    }
    return c;
  }, [views, inTime, showCancelled]);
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
        .sort((a, b) => {
          const ta = startUtc(a.booking, a.zones.start)?.getTime() ?? Infinity;
          const tb = startUtc(b.booking, b.zones.start)?.getTime() ?? Infinity;
          return (ta - tb) * (filter === "past" ? -1 : 1);
        }),
    [views, filter, showCancelled, group, inTime],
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
        <PageHeader eyebrow="Plan" title="Bookings" />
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
        eyebrow="Plan"
        title="Bookings"
        description={views.length ? `${pluralize(live, "booking")}${total > 0 ? ` · ${formatMoney(total, baseCurrency)} in total` : ""} · shown in the itinerary on their dates` : "Flights, trains and stays — with confirmation numbers at hand."}
        actions={
          <Button onClick={() => setDialog({ booking: null })}>
            <Plus /> Add booking
          </Button>
        }
      />
      <CheckInNotifier flights={checkIns} />
      {plan ? (
        <div className="flex flex-col gap-3">
          {plan.start && plan.end ? <TripStrip start={plan.start} end={plan.end} views={views.filter((v) => v.booking.trip_id === plan.tripId)} gaps={plan.gaps} today={today} onGap={addFor} onOpen={edit} /> : null}
          <GapsPanel gaps={plan.gaps} onAdd={addFor} />
        </div>
      ) : null}
      {!views.length ? (
        <EmptyState icon={Ticket} title="No bookings yet" description="Add flights, trains and hotels. They appear on the right day in your itinerary, and can be added as expenses in one tap." action={<Button onClick={() => setDialog({ booking: null })}><Plus /> Add your first booking</Button>} />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Booking type">
              {(["all", ...BOOKING_GROUPS] as const).map((g) => (
                <FilterChip key={g} active={group === g} onClick={() => setGroup(g)}>
                  {g === "all" ? "All" : BOOKING_GROUP_LABEL[g]}
                  <span className={cn("num text-xs", group === g ? "text-bg/70" : "text-muted")}>{counts[g]}</span>
                </FilterChip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-2" role="group" aria-label="When">
                {(["upcoming", "past", "all"] as const).map((f) => (
                  <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                    {f[0]!.toUpperCase() + f.slice(1)}
                  </FilterChip>
                ))}
              </div>
              {cancelledCount ? (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <Switch checked={showCancelled} onCheckedChange={setShowCancelled} aria-label="Show cancelled bookings" />
                  Show cancelled ({cancelledCount})
                </label>
              ) : null}
              <Segmented
                className="ml-auto"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "cards", label: "Cards", icon: <LayoutGrid /> },
                  { value: "table", label: "Table", icon: <Rows3 /> },
                ]}
              />
            </div>
          </div>
          {!filtered.length ? (
            <EmptyState compact icon={Ticket} title={`No ${filter === "all" ? "" : `${filter} `}bookings`} />
          ) : mode === "table" ? (
            <BookingsTable views={filtered} baseCurrency={baseCurrency} onOpen={edit} onAttachments={openAttachments} />
          ) : (
            <div className="flex flex-col gap-8">
              {groups.map(([day, list]) => (
                <section key={day} aria-label={day}>
                  <h2 className="mb-3 flex items-baseline gap-3 text-xl font-semibold">
                    {day === "No date" ? day : fmtDate(day, "EEEE, dd MMM yyyy")}
                    {day === today && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">TODAY</span>}
                  </h2>
                  <Stagger className="grid gap-3 md:grid-cols-2 *:min-w-0">
                    {list.map((v) => (
                      <StaggerItem key={v.booking.id}>
                        <BookingCard
                          view={v}
                          now={now}
                          baseCurrency={baseCurrency}
                          onEdit={() => edit(v)}
                          onDuplicate={() => setDialog({ booking: null, draft: duplicateDraft(v.booking) })}
                          onAttachments={() => openAttachments(v)}
                          onDelete={async () => {
                            if (!(await confirm({ title: `Delete “${v.booking.title}”?`, confirmLabel: "Delete booking" }))) return;
                            start(async () => {
                              const res = await deleteBooking(v.booking.id);
                              if (!res.ok) toast.error(res.error);
                              else toast.success("Booking deleted");
                            });
                          }}
                        />
                      </StaggerItem>
                    ))}
                  </Stagger>
                </section>
              ))}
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
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title="Attachments" description={view.booking.title}>
      <ul className="flex flex-col gap-1 pb-2">
        {view.attachments.map((a) => {
          const Icon = (DOCUMENT_TYPE_META[a.type as DocumentType] ?? DOCUMENT_TYPE_META.other).icon;
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onPick(a.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-surface-2">
                <Icon className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1 truncate font-medium">{a.title}</span>
                {!a.hasFile ? <span className="text-xs text-muted">No file</span> : null}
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
