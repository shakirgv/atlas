import { tr } from "@/lib/i18n";
/**
 * "Required for this trip": the documents one country stop needs, as slots that are filled by an
 * uploaded document or still missing. Pure: server, browser and tests.
 */
import { addMonths } from "date-fns";
import { isoDate, toDate } from "@/lib/dates";
import { parseChecklist } from "@/lib/entry";
import { normalizeDocumentType, type DocumentType } from "@/lib/types";

export type SlotDoc = { id: string; type: string; title: string; expiry_date: string | null; issue_date?: string | null; trip_id: string | null; trip_country_id: string | null };
type SlotBooking = { id: string; type: string; title: string; document_id: string | null; trip_country_id: string | null };
type SlotLeg = { key: string; label: string; bookingTitle: string | null; toName: string; fromName: string };
type SlotEntry = { requirement_type: string; document_id: string | null; checklist: unknown } | null;

export type DocSlot = {
  key: string;
  label: string;
  /** What the upload dialog starts with. */
  type: DocumentType;
  doc: { id: string; title: string } | null;
  /** A checklist item ticked on the Entry tab counts as done even without a file. */
  done: boolean;
  warning: string | null;
};

const HOTEL_TYPES = new Set(["hotel", "hostel", "apartment"]);
const VISA_TYPES = new Set(["e_visa", "visa_required", "visa_on_arrival"]);
/** Starter checklist items that already have a slot of their own. */
const COVERED = new Set(["starter-passport", "starter-accommodation", "starter-ticket", "starter-insurance"]);

const addMonthsIso = (iso: string, n: number) => isoDate(addMonths(toDate(iso)!, n));
const lower = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const mentions = (title: string, name: string) => Boolean(name) && lower(title).includes(lower(name));

export function documentSlots(input: {
  documents: SlotDoc[];
  passport: SlotDoc | null;
  tripId: string;
  tripCountryId: string;
  /** The trip's dates; the stop's own dates when the trip has none. */
  start: string | null;
  end: string | null;
  legs: SlotLeg[];
  bookings: SlotBooking[];
  entry: SlotEntry;
}): DocSlot[] {
  const { documents, passport, start, end } = input;
  const own = documents.filter((d) => d.trip_country_id === input.tripCountryId || (d.trip_id === input.tripId && !d.trip_country_id));
  const byId = new Map(documents.map((d) => [d.id, d]));
  const used = new Set<string>();
  const take = (d: SlotDoc | null | undefined) => {
    if (!d) return null;
    used.add(d.id);
    return { id: d.id, title: d.title };
  };
  const slots: DocSlot[] = [];

  // Passport: many countries ask for 6 months of validity after the trip ends.
  const passportWarning = passport?.expiry_date && end && passport.expiry_date < addMonthsIso(end, 6) ? "Expires less than 6 months after the trip ends" : null;
  slots.push({ key: "passport", label: tr("enums.documentType.passport"), type: "passport", doc: take(passport), done: Boolean(passport), warning: passportWarning });

  const insurance = documents.find((d) => d.type === "insurance" && (d.trip_id === input.tripId || d.trip_country_id === input.tripCountryId)) ?? null;
  const gap = insurance && start && end && ((insurance.issue_date && insurance.issue_date > start) || (insurance.expiry_date && insurance.expiry_date < end));
  slots.push({ key: "insurance", label: tr("countries.documentsTab.slotInsurance"), type: "insurance", doc: take(insurance), done: Boolean(insurance), warning: gap ? tr("countries.documentsTab.insuranceGap") : null });

  for (const leg of input.legs) {
    const booking = leg.bookingTitle ? input.bookings.find((b) => lower(b.title) === lower(leg.bookingTitle)) : undefined;
    const doc =
      (booking?.document_id && byId.get(booking.document_id)) ||
      own.find((d) => !used.has(d.id) && normalizeDocumentType(d.type) === "ticket" && (mentions(d.title, leg.toName) || mentions(d.title, leg.fromName) || (leg.bookingTitle && mentions(d.title, leg.bookingTitle))));
    slots.push({ key: `leg:${leg.key}`, label: tr("countries.documentsTab.slotTicket", { leg: leg.label }), type: "ticket", doc: take(doc), done: Boolean(doc), warning: null });
  }

  for (const b of input.bookings.filter((x) => HOTEL_TYPES.has(x.type) && x.trip_country_id === input.tripCountryId)) {
    const doc = (b.document_id && byId.get(b.document_id)) || own.find((d) => !used.has(d.id) && d.type === "accommodation" && mentions(d.title, b.title));
    slots.push({ key: `stay:${b.id}`, label: tr("countries.documentsTab.slotStay", { name: b.title }), type: "accommodation", doc: take(doc), done: Boolean(doc), warning: null });
  }

  const entry = input.entry;
  if (entry && VISA_TYPES.has(entry.requirement_type)) {
    const linked = entry.document_id ? byId.get(entry.document_id) : undefined;
    const visa = (linked && linked.type !== "passport" ? linked : undefined) ?? own.find((d) => d.type === "visa");
    slots.push({ key: "visa", label: tr("enums.expenseCategory.visa"), type: "visa", doc: take(visa), done: Boolean(visa), warning: null });
  }
  for (const item of parseChecklist(entry?.checklist)) {
    if (COVERED.has(item.id)) continue;
    const type: DocumentType = item.id === "starter-vaccination" ? "vaccination" : "other";
    const doc = type === "vaccination" ? own.find((d) => d.type === "vaccination") : own.find((d) => !used.has(d.id) && mentions(d.title, item.label));
    slots.push({ key: `entry:${item.id}`, label: item.label, type, doc: take(doc), done: Boolean(doc) || item.done, warning: null });
  }
  return slots;
}

/** Filled / total, for the prep % and the Heads-up. */
export function slotCounts(slots: DocSlot[]) {
  return { filled: slots.filter((s) => s.done).length, total: slots.length, missing: slots.filter((s) => !s.done).length, warnings: slots.filter((s) => s.warning).length };
}

type TripLegLike = { key: string; tripCountryId: string | null; isReturn: boolean; bookingTitle: string | null; from: { name: string; home?: boolean; tripCountryId: string | null }; to: { name: string } };

/** Slots for every stop of one trip, keyed by trip-country id. `legs` are the trip's legs (lib/trip-route). */
export function tripDocumentSlots(input: {
  trip: { id: string; start_date: string | null; end_date: string | null };
  countries: { id: string; arrive_date: string | null; depart_date: string | null }[];
  documents: SlotDoc[];
  passport: SlotDoc | null;
  bookings: (SlotBooking & { trip_id: string })[];
  entries: (NonNullable<SlotEntry> & { trip_country_id: string })[];
  legs: TripLegLike[];
}): Record<string, DocSlot[]> {
  const out: Record<string, DocSlot[]> = {};
  const bookings = input.bookings.filter((b) => b.trip_id === input.trip.id);
  for (const c of input.countries) {
    // The ways in and, for the last country, home: the same legs as the country's Budget tab.
    const legs = input.legs.filter((l) => l.tripCountryId === c.id && (l.isReturn || l.from.home || l.from.tripCountryId !== c.id));
    out[c.id] = documentSlots({
      documents: input.documents,
      passport: input.passport,
      tripId: input.trip.id,
      tripCountryId: c.id,
      start: input.trip.start_date ?? c.arrive_date,
      end: input.trip.end_date ?? c.depart_date,
      legs: legs.map((l) => ({ key: l.key, label: `${l.from.name} → ${l.to.name}`, bookingTitle: l.bookingTitle, toName: l.to.name, fromName: l.from.name })),
      bookings,
      entry: input.entries.find((e) => e.trip_country_id === c.id) ?? null,
    });
  }
  return out;
}
