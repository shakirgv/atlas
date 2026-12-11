"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CalendarPlus, ChevronDown, ChevronsDownUp, ChevronsUpDown, ExternalLink, Info, Loader2, MapPin, MoreHorizontal, PartyPopper, Pencil, Plus, Search, Sparkles, Star, Ticket, Trash2, Undo2, X } from "lucide-react";
import { createEventBooking, deleteEvent, findEventsWithAi, findTicketmasterEvents, setEventStatus } from "@/actions/events";
import { CATEGORY_LABEL, EVENT_CATEGORIES, EVENT_SOURCES, eventConflicts, groupByDate, HOLIDAY_TIP, hhmm, SOURCE_BADGE, STATUS_LABEL, type EventCategory, type EventSource, type EventStatus, type EventView, type TimedStop } from "@/lib/events/model";
import { countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { fmtClock } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { AddToItineraryDialog } from "./add-to-itinerary-dialog";
import { EventDialog, type EventCity } from "./event-dialog";

const BADGE_CLASS: Record<EventSource, string> = {
  holiday: "bg-planned-soft text-ink",
  ticketmaster: "bg-[#026CDF]/10 text-[#026CDF] dark:text-[#6aa8ff]",
  ai: "bg-dream-soft text-ink",
  manual: "bg-ink/5 text-ink/80",
};

export function SourceBadge({ source }: { source: EventSource }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", BADGE_CLASS[source])}>{source === "ai" ? <Sparkles className="size-3" /> : null}{SOURCE_BADGE[source]}</span>;
}

/** The time line of a card: "Sat 8 Mar · 19:00–22:00 (local time)", or the date range of a multi-day event. */
function when(e: EventView) {
  const range = e.endDate && e.endDate !== e.startDate ? `${fmtDate(e.startDate, "EEE d MMM")} – ${fmtDate(e.endDate, "EEE d MMM")}` : fmtDate(e.startDate, "EEE d MMM yyyy");
  const t = e.startTime ? `${fmtClock(hhmm(e.startTime))}${e.endTime ? `–${fmtClock(hhmm(e.endTime))}` : ""} local time` : e.category === "holiday" ? "All day" : null;
  return [range, t].filter(Boolean).join(" · ");
}

function EventCard({ e, cityName, stops, onEdit, onPlan }: { e: EventView; cityName: string | null; stops: TimedStop[]; onEdit: () => void; onPlan: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.failed"));
      if (done) toast.success(done);
      router.refresh();
    });
  const status = (s: EventStatus) => run(() => setEventStatus(e.id, e.status === s ? "suggested" : s));
  const conflicts = e.status === "going" || e.status === "booked" ? eventConflicts(e, stops) : [];
  const holiday = e.category === "holiday";
  return (
    <li className={cn("flex flex-col gap-2 rounded-[14px] border border-border bg-surface p-3.5", e.status === "dismissed" && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <SourceBadge source={e.source} />
        {!holiday ? <span className="text-[12px] text-muted">{CATEGORY_LABEL[e.category]}</span> : null}
        {e.status !== "suggested" ? <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-medium text-bg">{STATUS_LABEL[e.status]}</span> : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label={t("events.moreFor", { title: e.title })}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> {t("events.edit")}
            </DropdownMenuItem>
            {!holiday && !e.bookingId && e.tripId ? (
              <DropdownMenuItem onSelect={() => run(() => createEventBooking(e.id), "Booking created")}>
                <Ticket /> {t("events.createBooking")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => run(() => deleteEvent(e.id), "Event deleted")} className="text-danger">
              <Trash2 /> {t("events.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div>
        <h4 className="font-semibold leading-snug">
          {holiday ? (
            <Tooltip content={HOLIDAY_TIP}>
              <span className="inline-flex cursor-help items-center gap-1.5">
                {t("events.publicHoliday", { name: e.title })}
                <Info className="size-3.5 text-muted" />
              </span>
            </Tooltip>
          ) : (
            e.title
          )}
        </h4>
        <p className="text-[13px] text-muted">{when(e)}</p>
        {holiday ? <p className="text-[13px] text-muted">{[e.notes, countryName(e.countryCode)].filter(Boolean).join(" · ")}. {HOLIDAY_TIP}.</p> : null}
        {e.venue || cityName ? (
          <p className="flex items-center gap-1 text-[13px] text-ink/80">
            <MapPin className="size-3.5 shrink-0 text-muted" />
            {[e.venue, cityName].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        {e.price !== null ? <p className="text-[13px] text-ink/80">{e.price === 0 ? t("events.free") : t("events.fromPrice", { price: formatMoney(e.price, e.currency ?? "USD") })}</p> : null}
        {!holiday && e.notes ? <p className="mt-1 text-[13px] text-ink/75">{e.notes}</p> : null}
      </div>
      {e.source === "ai" ? (
        <div className="rounded-[10px] bg-dream-soft/60 px-2.5 py-1.5 text-[12px]">
          <p className="font-medium">{t("events.aiUnverified")}</p>
          <ul className="mt-0.5 flex flex-col">
            {e.sources.map((s) => (
              <li key={s.url} className="truncate">
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent hover:underline">
                  {s.title || new URL(s.url).hostname} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : e.url ? (
        <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex w-fit items-center gap-1 text-[13px] text-accent hover:underline">
          {e.source === "ticketmaster" ? t("events.ticketsOnTicketmaster") : t("events.eventPage")} <ExternalLink className="size-3.5" />
        </a>
      ) : null}
      {conflicts.length ? (
        <ul className="flex flex-col gap-1">
          {conflicts.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg bg-danger-soft px-2 py-1 text-xs" role="status">
              <AlertTriangle className="size-3.5 shrink-0 text-danger" />
              {t("events.overlaps", { title: c.title })}
              {c.start ? ` (${fmtClock(c.start)}${c.end ? `–${fmtClock(c.end)}` : ""})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {!holiday ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {e.status === "dismissed" ? (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => status("dismissed")}>
              <Undo2 /> {t("events.undoDismiss")}
            </Button>
          ) : (
            <>
              <Button size="sm" variant={e.status === "interested" ? "primary" : "secondary"} disabled={pending} onClick={() => status("interested")} aria-pressed={e.status === "interested"}>
                <Star /> {t("events.statuses.interested")}
              </Button>
              <Button size="sm" variant={e.status === "going" || e.status === "booked" ? "primary" : "secondary"} disabled={pending || e.status === "booked"} onClick={() => status("going")} aria-pressed={e.status === "going"}>
                <PartyPopper /> {t("events.statuses.going")}
              </Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => status("dismissed")}>
                <X /> {t("events.dismiss")}
              </Button>
              {e.itineraryItemId ? (
                <span className="ml-auto text-[12px] font-medium text-muted">{t("events.onItinerary")}</span>
              ) : e.tripId ? (
                <Button size="sm" variant="soft" className="ml-auto" disabled={pending} onClick={onPlan}>
                  <CalendarPlus /> {t("events.addToItinerary")}
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : e.status !== "dismissed" ? (
        <div>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => status("dismissed")}>
            <X /> {t("events.hide")}
          </Button>
        </div>
      ) : (
        <div>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => status("dismissed")}>
            <Undo2 /> {t("events.showAgain")}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Search: every word must appear in the title, venue, notes, city or country. */
function matches(e: EventView, q: string, cities: EventCity[]) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const city = cities.find((c) => c.id === e.cityId)?.name ?? "";
  const hay = [e.title, e.venue, e.notes, city, countryName(e.countryCode), CATEGORY_LABEL[e.category]].filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

export type EventsPanelProps = {
  events: EventView[];
  cities: EventCity[];
  /** The itinerary's timed stops, for the overlap warning on Going events. */
  stops: TimedStop[];
  /** A city page shows only that city; a trip tab only that trip. */
  scope: { cityId?: string; tripId?: string };
  ticketmaster: boolean;
  /** AI web search is on (Settings → AI): "Find events with AI" is shown. */
  aiEvents: boolean;
  /** Countries Nager.Date doesn't cover. */
  unsupported?: string[];
  /** Pre-set filters, e.g. from an itinerary day's "Events today". */
  initialDate?: string | null;
};

export function EventsPanel({ events, cities, stops, scope, ticketmaster, aiEvents, unsupported = [], initialDate = null }: EventsPanelProps) {
  const tx = useTranslations();
  const router = useRouter();
  const [category, setCategory] = useState<EventCategory | "">("");
  const [source, setSource] = useState<EventSource | "">("");
  const [status, setStatus] = useState<EventStatus | "" | "active">("active");
  const [tripId, setTripId] = useState(scope.tripId ?? "");
  const [cityId, setCityId] = useState(scope.cityId ?? "");
  const [date, setDate] = useState<string | null>(initialDate);
  const [editing, setEditing] = useState<EventView | "new" | null>(null);
  const [planning, setPlanning] = useState<EventView | null>(null);
  const [searchCity, setSearchCity] = useState(scope.cityId ?? "");
  const [tmNote, setTmNote] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // Dates whose events are folded away; a search shows every matching date open.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [busy, start] = useTransition();
  const trips = useMemo(() => [...new Map(cities.map((c) => [c.tripId, { id: c.tripId, title: c.tripTitle }])).values()], [cities]);
  const scopedCities = cities.filter((c) => (!scope.tripId || c.tripId === scope.tripId) && (!tripId || c.tripId === tripId));
  const shown = events.filter(
    (e) =>
      (!category || e.category === category) &&
      (!source || e.source === source) &&
      (status === "active" ? e.status !== "dismissed" : !status || e.status === status) &&
      (!tripId || e.tripId === tripId) &&
      (!cityId || e.cityId === cityId || (e.category === "holiday" && !e.cityId)) &&
      (!date || (date >= e.startDate && date <= (e.endDate ?? e.startDate))) &&
      matches(e, q, cities),
  );
  const groups = groupByDate(shown);
  const searching = q.trim().length > 0;
  const isOpen = (d: string) => searching || !collapsed.has(d);
  const allClosed = groups.length > 0 && groups.every((g) => collapsed.has(g.date));
  const toggle = (d: string) =>
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  const cityName = (id: string | null) => cities.find((c) => c.id === id)?.name ?? null;
  const targetCity = scope.cityId ?? searchCity;
  // The trip picks which cities the search and the City filter offer; a city of another trip is cleared.
  const pickTrip = (id: string) => {
    setTripId(id);
    if (id && searchCity && cities.find((c) => c.id === searchCity)?.tripId !== id) setSearchCity("");
    if (id && cityId && cities.find((c) => c.id === cityId)?.tripId !== id) setCityId("");
  };

  const findTm = () =>
    start(async () => {
      if (!targetCity) return void toast.error(tx("events.pickCity"));
      const res = await findTicketmasterEvents(targetCity);
      if (!res.ok) return void toast.error(res.error);
      const name = cityName(targetCity) ?? "this city";
      const r = res.data;
      setTmNote(r.found ? `${r.found} Ticketmaster ${r.found === 1 ? "event" : "events"} near ${name}${r.cached ? " (searched in the last 12 hours)" : `, ${r.added} new`}.` : `No events found from Ticketmaster for ${name}. Coverage varies a lot by country.`);
      router.refresh();
    });
  const findAi = () =>
    start(async () => {
      if (!targetCity) return void toast.error(tx("events.pickCity"));
      const t = toast.loading(tx("events.searchingWeb"));
      const res = await findEventsWithAi(targetCity);
      toast.dismiss(t);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.data.added ? `${res.data.added} ${res.data.added === 1 ? "event" : "events"} found by AI, unverified: check their sources.` : tx("events.aiNone"));
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setEditing("new")}>
          <Plus /> {tx("events.addEvent")}
        </Button>
        {!scope.tripId && !scope.cityId && trips.length > 1 ? (
          <NativeSelect value={tripId} onChange={(e) => pickTrip(e.target.value)} aria-label={tx("events.trip")} className="h-10 w-auto max-w-56">
            <option value="">{tx("events.allTrips")}</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        {!scope.cityId && (ticketmaster || aiEvents) ? (
          <NativeSelect value={searchCity} onChange={(e) => setSearchCity(e.target.value)} aria-label={tx("events.cityToSearch")} className="h-10 w-auto max-w-56" disabled={!(tripId || scope.tripId) || !scopedCities.length}>
            <option value="">{tripId || scope.tripId ? tx("events.cityToSearchPlaceholder") : tx("events.pickTripFirst")}</option>
            {(tripId || scope.tripId ? scopedCities : []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        {ticketmaster ? (
          <Button variant="secondary" onClick={findTm} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Search />} {tx("events.findEvents")}
          </Button>
        ) : null}
        {aiEvents ? (
          <Button variant="secondary" onClick={findAi} disabled={busy}>
            <Sparkles /> {tx("events.findWithAi")}
          </Button>
        ) : null}
      </div>
      {!aiEvents ? <p className="text-[12px] text-muted">{tx("events.aiHint")}</p> : null}
      {!ticketmaster ? <p className="text-[12px] text-muted">{tx("events.ticketmasterHint")}</p> : null}
      {tmNote ? <p className="rounded-[10px] bg-ink/5 px-3 py-2 text-[13px]">{tmNote}</p> : null}
      {unsupported.map((cc) => (
        <p key={cc} className="rounded-[10px] bg-planned-soft px-3 py-2 text-[13px]">
          Holiday data not available for {countryName(cc)}. Add its holidays by hand with Add event (category Public holiday).
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("events.searchPlaceholder")} aria-label={tx("events.searchLabel")} className="h-9 pl-9" />
        </div>
        {groups.length > 1 && !searching ? (
          <Button size="sm" variant="ghost" onClick={() => setCollapsed(allClosed ? new Set() : new Set(groups.map((g) => g.date)))}>
            {allClosed ? <ChevronsUpDown /> : <ChevronsDownUp />} {allClosed ? tx("events.expandAll") : tx("events.collapseAll")}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {!scope.cityId ? (
          <NativeSelect value={cityId} onChange={(e) => setCityId(e.target.value)} aria-label={tx("events.city")} className="h-9 w-auto">
            <option value="">{tx("events.allCities")}</option>
            {scopedCities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as EventCategory | "")} aria-label={tx("events.category")} className="h-9 w-auto">
          <option value="">{tx("events.allCategories")}</option>
          {EVENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={source} onChange={(e) => setSource(e.target.value as EventSource | "")} aria-label={tx("events.source")} className="h-9 w-auto">
          <option value="">{tx("events.allSources")}</option>
          {EVENT_SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_BADGE[s]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as EventStatus | "" | "active")} aria-label={tx("events.status")} className="h-9 w-auto">
          <option value="active">{tx("events.allButDismissed")}</option>
          <option value="">{tx("events.all")}</option>
          {(["suggested", "interested", "going", "booked", "dismissed"] as const).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </NativeSelect>
        {date ? (
          <Button size="sm" variant="secondary" onClick={() => setDate(null)}>
            {fmtDate(date, "EEE d MMM")} <X />
          </Button>
        ) : null}
      </div>
      {!groups.length ? (
        <EmptyState compact icon={PartyPopper} title={events.length ? tx("events.noMatchTitle") : tx("events.emptyTitle")} description={events.length ? (searching ? tx("events.noMatchSearch") : tx("events.noMatchDescription")) : tx("events.emptyDescription")} />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((g) => (
            <section key={g.date} aria-label={fmtDate(g.date)}>
              <h3>
                <button type="button" onClick={() => toggle(g.date)} aria-expanded={isOpen(g.date)} disabled={searching} className="mb-2 flex w-full items-center gap-2 rounded-lg py-1 text-left text-[13px] font-semibold text-muted hover:text-ink">
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", !isOpen(g.date) && "-rotate-90")} />
                  <span>{fmtDate(g.date, "EEEE d MMMM yyyy")}</span>
                  <span className="rounded-full bg-ink/5 px-1.5 text-[11px] font-medium">{g.events.length}</span>
                  {!isOpen(g.date) ? <span className="min-w-0 truncate font-normal">{g.events.map((e) => e.title).join(" · ")}</span> : null}
                </button>
              </h3>
              {isOpen(g.date) ? (
                <ul className="grid gap-2 md:grid-cols-2">
                  {g.events.map((e) => (
                    <EventCard key={e.id} e={e} cityName={cityName(e.cityId)} stops={stops} onEdit={() => setEditing(e)} onPlan={() => setPlanning(e)} />
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      )}
      <EventDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} event={editing === "new" ? null : editing} cities={cities.filter((c) => !scope.tripId || c.tripId === scope.tripId)} defaults={{ cityId: scope.cityId ?? (cityId || null), date }} />
      {planning ? <AddToItineraryDialog event={planning} onClose={() => setPlanning(null)} /> : null}
    </div>
  );
}
