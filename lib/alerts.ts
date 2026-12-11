import { tr } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { scopeOf } from "@/lib/budget";
import { countryTabHref } from "@/lib/country-tabs";
import { daysUntil, fmtDate, todayIso, toDate } from "@/lib/dates";
import { documentWarnings } from "@/lib/document-warnings";
import { isDreamTrip } from "@/lib/map-status";
import { REQUIREMENT_META, type EntryRow } from "@/lib/entry";
import { JETLAG_STRONG_HOURS, jetLagLabel } from "@/lib/jetlag";
import type { LegView } from "@/lib/server/route-data";
import type { CountryVM } from "@/lib/data";
import { normalizeDocumentType, type DocumentRow, type Expense, type Trip } from "@/lib/types";

export type Alert = { id: string; level: "danger" | "warning" | "info"; title: string; detail: string; href: string; kind: "passport" | "document" | "dates" | "budget" | "entry" | "jetlag" | "booking" | "packing" | "insurance" | "weather" | "places" | "events"; /** Label of the link, when the kind's usual one doesn't say enough. */ action?: string };

/**
 * Passport must be valid 6 months after a trip's end date. Built from the one deduplicated list
 * (lib/document-warnings), and only for real trips: a dream trip's note never reaches the Heads-up.
 */
export function passportWarnings(documents: DocumentRow[], trips: Trip[], today = todayIso()): Alert[] {
  return documentWarnings(documents, trips, today)
    .filter((w) => !w.dream)
    .map((w) => ({ id: `passport-${w.docId}-${w.tripId}`, level: w.level, kind: "passport" as const, title: w.title, detail: w.subtitle ? `${w.subtitle} · ${w.detail}` : w.detail, href: w.href }));
}

/**
 * Visa and entry items for the heads-up list. The passport rule is skipped because `passportWarnings`
 * already reports it per trip, and re-check reminders fold into one line so they can't crowd out real problems.
 */
export function entryAlerts(rows: EntryRow[]): Alert[] {
  const out: Alert[] = [];
  // Dream trips are notes, not alarms: the Heads-up leaves them out.
  rows = rows.filter((r) => !r.dream);
  for (const r of rows) {
    for (const w of r.warnings) {
      if (w.id === "passport" || w.id === "recheck" || w.level === "info") continue;
      // "Apply for Kazakhstan e-Visa by 01 Feb": the one line that says what to do and when.
      const title = w.id === "apply_by" && r.applyBy && w.level === "warning" && w.label !== "Apply today" ? tr("dashboard.alerts.applyForBy", { country: r.name, requirement: REQUIREMENT_META[r.type].label, date: fmtDate(r.applyBy, "dd MMM") }) : `${r.flag} ${r.name}: ${w.label}`;
      out.push({ id: `entry-${r.tripCountryId}-${w.id}`, level: w.level, kind: "entry", title, detail: tr("dashboard.alerts.visaAndEntry"), href: countryTabHref(r.tripCountryId, "entry") });
    }
  }
  const recheck = rows.filter((r) => r.warnings.some((w) => w.id === "recheck"));
  if (recheck.length) {
    out.push({
      id: "entry-recheck",
      level: "warning",
      kind: "entry",
      title: recheck.length === 1 ? tr("dashboard.alerts.recheckOne", { country: recheck[0]!.name }) : tr("dashboard.alerts.recheckOne", { country: tr("units.countries", { count: recheck.length }) }),
      detail: tr("dashboard.alerts.recheckBody"),
      // One country opens its Entry tab, where "Check official sources" and "Mark as verified today" are.
      href: recheck.length === 1 ? countryTabHref(recheck[0]!.tripCountryId, "entry") : "/documents?tab=entry",
      action: recheck.length === 1 ? tr("dashboard.alerts.reverifyAction") : undefined,
    });
  }
  return out;
}

/** A note for big time shifts in the next two weeks. */
export function jetLagAlerts(legs: LegView[], today = todayIso()): Alert[] {
  return legs.flatMap((l) => {
    const left = daysUntil(l.arrive, toDate(today)!);
    if (left === null || left < 0 || left > 14 || !l.jetlag || Math.abs(l.jetlag.shift) < JETLAG_STRONG_HOURS) return [];
    return [{ id: `jetlag-${l.key}`, level: "info" as const, kind: "jetlag" as const, title: tr("dashboard.alerts.timeShift", { place: l.toName }), detail: jetLagLabel(l.jetlag), href: `/itinerary?country=${l.tripCountryId}` }];
  });
}

type ExpiringDoc = Pick<DocumentRow, "id" | "title" | "type" | "expiry_date"> & { archived_at?: string | null };

/**
 * Documents that need renewing: those that expire within 90 days (red under 30) or have expired, and
 * aren't already superseded. An old passport kept next to a newer valid one is history, not a problem.
 */
export function expiringDocuments<T extends ExpiringDoc>(documents: T[], today = todayIso()): (T & { daysLeft: number })[] {
  const live = documents.filter((d) => !d.archived_at);
  const now = toDate(today)!;
  const left = (d: ExpiringDoc) => daysUntil(d.expiry_date, now);
  return live
    .map((d) => ({ ...d, daysLeft: left(d) }))
    .filter((d): d is T & { daysLeft: number } => d.daysLeft !== null && d.daysLeft < EXPIRY_WARN_DAYS)
    .filter((d) => !live.some((o) => o.id !== d.id && normalizeDocumentType(o.type) === normalizeDocumentType(d.type) && (left(o) ?? -1) >= EXPIRY_WARN_DAYS))
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export const EXPIRY_WARN_DAYS = 90;
export const EXPIRY_URGENT_DAYS = 30;

export function documentExpiryAlerts(documents: ExpiringDoc[], today = todayIso()): Alert[] {
  return expiringDocuments(documents, today).map((d) => ({
    id: `doc-${d.id}`,
    level: d.daysLeft < EXPIRY_URGENT_DAYS ? "danger" : "warning",
    kind: "document",
    title: d.daysLeft < 0 ? tr("dashboard.alerts.documentExpired", { document: d.title }) : d.daysLeft === 0 ? tr("dashboard.alerts.documentExpiresToday", { document: d.title }) : tr("lib.alerts.expires", { title: d.title, days: tr("units.days", { count: d.daysLeft }) }),
    detail: tr("dashboard.alerts.expiryDate", { date: fmtDate(d.expiry_date) }),
    href: `/documents?open=${d.id}`,
  }));
}

export function buildAlerts({ documents, trips, countries, expenses, entries = [], legs = [], baseCurrency = "USD" }: { documents: DocumentRow[]; trips: Trip[]; countries: CountryVM[]; expenses: Expense[]; entries?: EntryRow[]; legs?: LegView[]; baseCurrency?: string }): Alert[] {
  const alerts: Alert[] = [...passportWarnings(documents, trips), ...entryAlerts(entries), ...jetLagAlerts(legs)];
  // A dream trip's countries raise nothing here: no dates and no visa yet is what a dream trip is.
  const dreamTrips = new Set(trips.filter((t) => isDreamTrip(t)).map((t) => t.id));
  countries = countries.filter((c) => !dreamTrips.has(c.trip_id));
  alerts.push(...documentExpiryAlerts(documents));
  const undated = countries.filter((c) => c.status !== "visited" && (!c.arrive_date || !c.depart_date));
  if (undated.length) {
    alerts.push({
      id: "undated",
      level: "info",
      kind: "dates",
      title: undated.length === 1 ? tr("lib.alerts.hasNoDates", { flag: undated[0]!.flag, name: undated[0]!.name }) : tr("lib.alerts.haveNoDates", { countries: tr("units.countries", { count: undated.length }) }),
      detail: undated.slice(0, 4).map((c) => c.name).join(", ") + (undated.length > 4 ? "…" : ""),
      href: `/countries/${undated[0]!.id}?edit=1`,
    });
  }
  for (const c of countries) {
    const cap = Number(c.budget ?? 0);
    if (!cap) continue;
    // Planned costs count against a cap too; a cost saved as "Getting there & back" or "Trip-wide" doesn't.
    const own = expenses.filter((e) => !e.cancelled_at && scopeOf(e) === c.id);
    const spent = own.filter((e) => e.kind === "actual").reduce((s, e) => s + Number(e.amount_base), 0);
    const committed = own.reduce((s, e) => s + Number(e.amount_base), 0);
    if (committed > cap) {
      alerts.push({ id: `budget-${c.id}`, level: spent > cap ? "danger" : "warning", kind: "budget", title: tr("budget.alerts.capOver", { flag: c.flag, name: c.name, amount: formatMoney(committed - cap, baseCurrency) }), detail: tr("budget.capsCard.capLine", { spent: formatMoney(spent, baseCurrency), planned: formatMoney(committed - spent, baseCurrency), cap: formatMoney(cap, baseCurrency) }), href: countryTabHref(c.id, "budget") });
    }
  }
  const rank = { danger: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => rank[a.level] - rank[b.level]);
}

type TicketPlace = { id: string; name: string; ticket_needed?: boolean | null; ticket_booked?: boolean | null; must_see?: boolean | null; city_id: string };
type PlaceDay = { dayNumber: number; date: string | null };

/** Within this many days a ticket that is not booked is urgent. */
export const TICKET_URGENT_DAYS = 14;

/**
 * Tickets still to book, for the heads-up list. A place on a day within two weeks gets its own item (more urgent
 * the closer the day); the rest fold into one line, "3 tickets to book", that opens the list filtered to them.
 */
export function ticketAlerts(places: TicketPlace[], scheduleOf: (id: string) => PlaceDay[], today = todayIso()): Alert[] {
  const open = places.filter((p) => p.ticket_needed && !p.ticket_booked);
  const out: Alert[] = [];
  const rest: TicketPlace[] = [];
  for (const p of open) {
    const soon = scheduleOf(p.id)
      .map((d) => ({ ...d, left: d.date ? daysUntil(d.date, toDate(today)!) : null }))
      .filter((d): d is PlaceDay & { left: number } => d.left !== null && d.left >= 0 && d.left <= TICKET_URGENT_DAYS)
      .sort((a, b) => a.left - b.left)[0];
    if (!soon) {
      rest.push(p);
      continue;
    }
    out.push({
      id: `ticket-${p.id}`,
      level: soon.left <= 3 ? "danger" : "warning",
      kind: "places",
      title: tr("places.alerts.bookTickets", { name: p.name }),
      detail: tr("places.alerts.dayIs", { day: soon.dayNumber, when: soon.left === 0 ? "today" : soon.left === 1 ? "tomorrow" : "later", days: soon.left }),
      href: `/places?open=${p.id}`,
      action: tr("cities.map.openPlace"),
    });
  }
  if (rest.length) {
    out.push({
      id: "tickets-to-book",
      level: "info",
      kind: "places",
      title: tr("units.tickets", { count: rest.length }) + " to book",
      detail: rest.slice(0, 4).map((p) => p.name).join(", ") + (rest.length > 4 ? "…" : ""),
      href: "/places?tickets=1",
      action: tr("places.alerts.showPlaces"),
    });
  }
  return out;
}

/** Must-see places that are on no day yet, in a trip that is still ahead. */
export function mustSeeAlerts(places: TicketPlace[], scheduled: Set<string>): Alert[] {
  const open = places.filter((p) => p.must_see && !scheduled.has(p.id));
  if (!open.length) return [];
  return [
    {
      id: "must-see-unscheduled",
      level: "info",
      kind: "places",
      title: tr("lib.alerts.notItinerary", { mustSeePlaces: tr("units.mustSeePlaces", { count: open.length }) }),
      detail: open.slice(0, 4).map((p) => p.name).join(", ") + (open.length > 4 ? "…" : ""),
      href: "/places?must=1&unscheduled=1",
      action: tr("cities.places.addToDay"),
    },
  ];
}
