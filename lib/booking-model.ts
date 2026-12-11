import { tr } from "@/lib/i18n";
/**
 * The booking model beyond the bare row: payment status, type groups, the type-specific `details`, and
 * safe reads of the columns 022_booking_details.sql adds (they are absent until it runs).
 * Pure: server, browser and tests.
 */
import { z } from "zod";
import type { Booking, BookingType } from "@/lib/types";

export const PAYMENT_STATUSES = ["not_paid", "deposit", "paid", "pay_at_property"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const BOOKING_STATUS_META: Record<"pending" | "booked" | "cancelled", { label: string; tip: string }> = {
  pending: { get label() { return tr("enums.bookingStatus.pending"); }, get tip() { return tr("bookings.statusTip.pending"); } },
  booked: { get label() { return tr("enums.bookingStatus.booked"); }, get tip() { return tr("bookings.statusTip.booked"); } },
  cancelled: { get label() { return tr("enums.bookingStatus.cancelled"); }, get tip() { return tr("bookings.statusTip.cancelled"); } },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tip: string }> = {
  not_paid: { get label() { return tr("enums.paymentStatus.not_paid"); }, get tip() { return tr("bookings.paymentTip.not_paid"); } },
  deposit: { get label() { return tr("enums.paymentStatus.deposit"); }, get tip() { return tr("bookings.paymentTip.deposit"); } },
  paid: { get label() { return tr("enums.paymentStatus.paid"); }, get tip() { return tr("bookings.paymentTip.paid"); } },
  pay_at_property: { get label() { return tr("enums.paymentStatus.pay_at_property"); }, get tip() { return tr("bookings.paymentTip.pay_at_property"); } },
};

export const TRANSPORT_TYPES: readonly BookingType[] = ["flight", "train", "bus", "ferry", "car"];
export const STAY_TYPES: readonly BookingType[] = ["hotel", "hostel", "apartment"];

export const BOOKING_GROUPS = ["transport", "stays", "tours", "other"] as const;
export type BookingGroup = (typeof BOOKING_GROUPS)[number];
export const BOOKING_GROUP_LABEL: Record<BookingGroup, string> = { get transport() { return tr("bookings.groups.transport"); }, get stays() { return tr("bookings.groups.stays"); }, get tours() { return tr("bookings.groups.tours"); }, get other() { return tr("bookings.groups.other"); } };

export function bookingGroup(type: string): BookingGroup {
  if ((TRANSPORT_TYPES as readonly string[]).includes(type)) return "transport";
  if ((STAY_TYPES as readonly string[]).includes(type)) return "stays";
  if (type === "tour") return "tours";
  return "other";
}

export const isTransport = (type: string) => bookingGroup(type) === "transport";
export const isStay = (type: string) => bookingGroup(type) === "stays";
/** Ends in two places (a flight, a train): each end has its own zone. A car is picked up and dropped off, also two. */
export const hasTwoEnds = isTransport;

/** One end of a journey, or the address of a stay / meeting point of a tour. */
export const endpointSchema = z.object({
  code: z.string().max(8).nullish(),
  name: z.string().max(200).nullish(),
  city: z.string().max(120).nullish(),
  country: z.string().length(2).nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  tz: z.string().max(64).nullish(),
});
export type Endpoint = z.infer<typeof endpointSchema>;

const text = (max: number) => z.string().max(max).nullish();

/** Type-specific fields. Every field is optional; a type shows only its own in the form. */
export const detailsSchema = z.object({
  carrier: text(120),
  number: text(40),
  from: endpointSchema.nullish(),
  to: endpointSchema.nullish(),
  terminal_from: text(20),
  terminal_to: text(20),
  seat: text(40),
  baggage: text(120),
  /** Checked baggage allowance in kg, all pieces together. Packing compares the checked bag against it. */
  baggage_kg: z.number().min(0).max(200).nullish(),
  car_no: text(20),
  room_type: text(120),
  breakfast: z.boolean().nullish(),
  guests: z.number().int().min(0).max(99).nullish(),
  phone: text(60),
  email: text(160),
  car_class: text(80),
  provider: text(120),
  /** A stay's address in the local language and script, and its transliteration, for the SOS taxi card. */
  local_address: text(400),
  local_translit: text(400),
});
export type BookingDetails = z.infer<typeof detailsSchema>;

/** The columns 022 adds, read safely: before it runs they are undefined. */
export type BookingExtras = {
  startTz: string | null;
  endTz: string | null;
  tzGuessed: boolean;
  fromCity: string | null;
  paymentStatus: PaymentStatus;
  amountPaid: number | null;
  paymentDue: string | null;
  freeCancelUntil: string | null;
  notes: string | null;
  details: BookingDetails;
};

export function extrasOf(b: Booking): BookingExtras {
  const parsed = detailsSchema.safeParse(b.details ?? {});
  const pay = (PAYMENT_STATUSES as readonly string[]).includes(b.payment_status ?? "") ? (b.payment_status as PaymentStatus) : legacyPayment(b);
  return {
    startTz: b.start_tz ?? null,
    endTz: b.end_tz ?? null,
    tzGuessed: Boolean(b.tz_guessed),
    fromCity: b.from_city ?? null,
    paymentStatus: pay,
    amountPaid: b.amount_paid != null ? Number(b.amount_paid) : null,
    paymentDue: b.payment_due ?? null,
    freeCancelUntil: b.free_cancel_until ? b.free_cancel_until.slice(0, 16) : null,
    notes: b.notes ?? null,
    details: parsed.success ? parsed.data : {},
  };
}

/** What 022 sets for a row before it has a payment status: a confirmed ticket was paid; a stay may not be. */
function legacyPayment(b: Pick<Booking, "status" | "type">): PaymentStatus {
  return b.status === "booked" && !isStay(b.type) ? "paid" : "not_paid";
}

export const isCancelled = (b: Pick<Booking, "status">) => b.status === "cancelled";
/** Bookings that count: in totals, the itinerary, gaps and Heads-up. */
export const liveBookings = <T extends Pick<Booking, "status">>(list: T[]) => list.filter((b) => !isCancelled(b));

/** A flight number in a title: "AZAL J2 8015" → carrier "AZAL", number "J2 8015". */
export function splitCarrier(title: string | null | undefined): { carrier: string | null; number: string | null } {
  const t = (title ?? "").trim();
  const m = t.match(/^(.*?)\s*\b((?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d{1,4}[A-Z]?)$/);
  if (!m) {
    // A train or bus number: "Sapsan 752A", "Red Arrow 002".
    const n = t.match(/^(.+?)\s+(\d{1,4}[A-Z]?)$/);
    return n ? { carrier: n[1]!, number: n[2]! } : { carrier: t || null, number: null };
  }
  return { carrier: m[1]!.trim() || null, number: m[2]!.replace(/^([A-Z0-9]{2})(\d)/, "$1 $2") };
}

/** "AZAL J2 8015": what a journey's title becomes from its carrier and number. */
export const carrierTitle = (d: Pick<BookingDetails, "carrier" | "number">) => [d.carrier, d.number].filter(Boolean).join(" ").trim();
