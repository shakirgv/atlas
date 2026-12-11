import { tr } from "@/lib/i18n";
import { z } from "zod";
import { ITEM_KINDS } from "@/lib/item-icons";
import { detailsSchema, PAYMENT_STATUSES } from "@/lib/booking-model";
import {
  BOOKING_STATUSES,
  BOOKING_TYPES,
  DOCUMENT_TYPES,
  ENTRY_STATUSES,
  EXPENSE_CATEGORIES,
  EXPENSE_KINDS,
  GEO_STATUSES,
  PAYMENT_METHODS,
  PLACE_CATEGORIES,
  PLACE_STATUSES,
  REQUIREMENT_TYPES,
  RETURN_AGAIN,
  STOP_TYPES,
  TRANSPORT_MODES,
  TRIP_STATUSES,
  VALIDITY_RULE_FROM,
} from "@/lib/types";

const dateStr = z
  .string()
  .nullish()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), { error: () => tr("validation.fullDate") })
  .transform((v) => (v ? v : null));

const timeStr = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, { error: () => tr("validation.timeFormat") })
  .or(z.literal(""))
  .nullish()
  .transform((v) => (v ? v : null));

const optText = (max = 5000) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim() : null));

const optNumber = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    if (!Number.isFinite(n)) {
      ctx.addIssue({ code: "custom", message: tr("validation.number") });
      return z.NEVER;
    }
    return n;
  });

const optUuid = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(z.uuid().nullable());

const currency = z.string().regex(/^[A-Z]{3}$/, { error: () => tr("validation.currencyCode") });

export const transportMode = z
  .enum(TRANSPORT_MODES)
  .or(z.literal(""))
  .nullish()
  .transform((v) => (v ? v : null));

export const timeZoneStr = z
  .string()
  .trim()
  .max(64)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => {
    if (!v) return true;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, { error: () => tr("validation.timeZone") });

const countryCode = z
  .string()
  .regex(/^[A-Za-z]{2}$/, { error: () => tr("validation.pickCountry") })
  .or(z.literal(""))
  .nullish()
  .transform((v) => (v ? v.toUpperCase() : null));

function endAfterStart<T extends Record<string, unknown>>(startKey: keyof T, endKey: keyof T) {
  return (v: T, ctx: z.RefinementCtx) => {
    const s = v[startKey] as string | null;
    const e = v[endKey] as string | null;
    if (s && e && e < s) ctx.addIssue({ code: "custom", path: [endKey as string], message: tr("validation.endAfterStart") });
  };
}

export const tripSchema = z
  .object({
    title: z.string().trim().min(1, { error: () => tr("validation.tripNameRequired") }).max(120),
    description: optText(2000),
    status: z.enum(TRIP_STATUSES).default("planning"),
    start_date: dateStr,
    end_date: dateStr,
    total_budget: optNumber,
    /** 1 = travelling solo; null = not set. Needs 013_trip_travellers.sql. */
    travellers: z.number().int().min(1).max(99).nullish(),
  })
  .superRefine(endAfterStart("start_date", "end_date"));
export type TripInput = z.input<typeof tripSchema>;

export const tripCountrySchema = z
  .object({
    status: z.enum(GEO_STATUSES),
    arrive_date: dateStr,
    depart_date: dateStr,
    budget: optNumber,
    notes: optText(20000),
    transport_mode: transportMode,
    /** The leg's notes: the old free text lives on here. */
    transport_note: optText(500),
    // The structured leg. Needs 017_country_leg.sql.
    transport_from: optText(160),
    transport_to: optText(160),
    transport_carrier: optText(80),
    transport_number: optText(40),
    transport_depart_date: dateStr,
    transport_depart_time: timeStr,
    transport_arrive_time: timeStr,
    transport_price: optNumber.refine((v) => v === null || v >= 0, { error: () => tr("errors.server.validation.useAPositiveAmount") }),
    transport_booked: z.boolean().optional().default(false),
  })
  .superRefine(endAfterStart("arrive_date", "depart_date"));
export type TripCountryInput = z.input<typeof tripCountrySchema>;
export type TripCountryOutput = z.output<typeof tripCountrySchema>;

export const citySchema = z
  .object({
    name: z.string().trim().min(1, { error: () => tr("validation.nameRequired") }).max(120),
    status: z.enum(GEO_STATUSES),
    arrive_date: dateStr,
    depart_date: dateStr,
    notes: optText(20000),
    lat: optNumber,
    lng: optNumber,
    timezone: timeZoneStr,
    transport_mode: transportMode,
    /** The leg's notes: the old free text lives on here. */
    transport_note: optText(500),
    // The structured leg. Needs 019_city_details.sql.
    transport_from: optText(160),
    transport_to: optText(160),
    transport_carrier: optText(80),
    transport_number: optText(40),
    transport_depart_date: dateStr,
    transport_depart_time: timeStr,
    transport_arrive_time: timeStr,
    transport_price: optNumber.refine((v) => v === null || v >= 0, { error: () => tr("errors.server.validation.useAPositiveAmount") }),
    transport_booked: z.boolean().optional().default(false),
  })
  .superRefine(endAfterStart("arrive_date", "depart_date"));
export type CityInput = z.input<typeof citySchema>;
export type CityOutput = z.output<typeof citySchema>;

export const newCitySchema = z.object({
  name: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
});

/** What "New trip" sends besides the trip itself: its route, and what a template adds. */
export const newTripExtrasSchema = z.object({
  stops: z
    .array(z.object({ sourceId: z.uuid().optional(), code: z.string().length(2), cities: z.array(newCitySchema.extend({ sourceId: z.uuid().optional() })).max(200) }))
    .max(300)
    .default([]),
  copyFrom: z.uuid().optional(),
  defaultPacking: z.boolean().default(false),
  budgetLines: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: z.number().positive().max(1e12) })).max(20).default([]),
});
export type NewTripExtras = z.input<typeof newTripExtrasSchema>;

export const placeSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("validation.nameRequired") }).max(160),
  city_id: z.uuid({ error: () => tr("validation.pickCity") }),
  category: z.enum(PLACE_CATEGORIES),
  status: z.enum(PLACE_STATUSES),
  lat: optNumber,
  lng: optNumber,
  address: optText(300),
  url: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || /^https?:\/\//i.test(v), { error: () => tr("validation.linkProtocol") }),
  rating: optNumber.refine((v) => v === null || (v >= 1 && v <= 5), { error: () => tr("validation.ratingRange") }),
  cost_estimate: optNumber,
  cost_currency: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
  opening_hours: optText(300),
  notes: optText(20000),
  // Planning details (020_place_planning.sql). All optional, so a save that leaves them out changes nothing.
  must_see: z.boolean().nullish().transform((v) => v === true),
  visit_minutes: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 5 && v <= 1440), { error: () => tr("errors.server.validation.use5MinutesTo24") }),
  ticket_needed: z.boolean().nullish().transform((v) => v === true),
  ticket_price: optNumber,
  ticket_booked: z.boolean().nullish().transform((v) => v === true),
  ticket_url: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || /^https?:\/\//i.test(v), { error: () => tr("errors.server.validation.ticketLinkMustStartWith") }),
  phone: optText(60),
  source: optText(120),
  // Not stored on the place: Add to day creates the itinerary stop on save.
  add_to_day: optUuid,
  add_time: timeStr,
});
export type PlaceInput = z.input<typeof placeSchema>;

export const stopSchema = z.object({
  title: z.string().trim().min(1, { error: () => tr("validation.titleRequired") }).max(200),
  type: z.enum(STOP_TYPES),
  start_time: timeStr,
  end_time: timeStr,
  place_id: optUuid,
  notes: optText(5000),
});
export type StopInput = z.input<typeof stopSchema>;

/** Planner fields of a stop (021_itinerary_planning.sql). Saved apart, so a stop still saves before that file runs. */
export const stopPlanSchema = z.object({
  kind: z.enum(ITEM_KINDS).nullable(),
  fixed_time: z.boolean(),
  keep_time: z.boolean(),
  booking_id: z.uuid().nullable(),
  travel_mode: z.enum(["walk", "metro", "taxi", "bus"]).nullable(),
  travel_minutes: z.number().int().min(0).max(1440).nullable(),
  duration_minutes: z.number().int().min(5).max(1440).nullable(),
});
export type StopPlanInput = z.input<typeof stopPlanSchema>;

export const daySchema = z.object({
  title: optText(160),
  notes: optText(10000),
  city_id: optUuid,
  date: dateStr,
  // 021_itinerary_planning.sql
  both_cities: z.boolean().optional(),
  auto_time: z.boolean().optional(),
});

export const expenseSchema = z.object({
  trip_id: z.uuid({ error: () => tr("common.pickTrip") }),
  trip_country_id: optUuid,
  city_id: optUuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") }),
  title: optText(2000),
  category: z.enum(EXPENSE_CATEGORIES),
  kind: z.enum(EXPENSE_KINDS),
  amount: z.coerce.number<number | string>().positive({ error: () => tr("validation.amountRequired") }),
  currency,
  fx_rate: z.coerce.number<number | string>().positive({ error: () => tr("validation.ratePositive") }),
  notes: optText(2000),
  payment_method: z.enum(PAYMENT_METHODS).default("card"),
  wallet_id: optUuid,
  /** Where it counts: null = from its country and title. */
  scope: z.enum(["country", "transit", "trip"]).nullish().transform((v) => v ?? null),
  /** A per-day estimate: rate × days (null days = the city's stay). The amount is rate × days. */
  per_day_rate: optNumber.refine((v) => v === null || v > 0, { error: () => tr("errors.server.validation.enterADailyRate") }),
  per_day_days: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 3660), { error: () => tr("errors.server.validation.enterWholeDays") }),
  card_label: optText(60),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

/** Paying an estimate: what was paid, how, and whether it was only part of it (a deposit). */
export const markPaidSchema = z.object({
  amount: z.coerce.number<number | string>().positive({ error: () => tr("errors.server.validation.enterTheAmountPaid") }),
  currency,
  fx_rate: z.coerce.number<number | string>().positive({ error: () => tr("validation.ratePositive") }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") }),
  payment_method: z.enum(PAYMENT_METHODS),
  wallet_id: optUuid,
  card_label: optText(60),
  partial: z.boolean().default(false),
});
export type MarkPaidInput = z.input<typeof markPaidSchema>;

const positive = (message: string) => z.coerce.number<number | string>().positive(message);
const cashDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") });
const optCurrency = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(currency.nullable());
const optFee = optNumber.refine((v) => v === null || v >= 0, { error: () => tr("validation.feeNegative") });

export const walletSchema = z.object({
  currency,
  label: optText(60),
  low_balance_alert: optNumber.refine((v) => v === null || v >= 0, { error: () => tr("validation.alertNegative") }),
});
export type WalletInput = z.input<typeof walletSchema>;

export const withdrawalSchema = z.object({
  wallet_id: z.uuid(),
  date: cashDate,
  received: positive("Enter the cash you received"),
  charged: positive("Enter what your card was charged"),
  charged_currency: currency,
  fee: optFee,
  fee_currency: optCurrency,
  note: optText(300),
  trip_id: optUuid,
  trip_country_id: optUuid,
});
export type WithdrawalInputRaw = z.input<typeof withdrawalSchema>;

export const exchangeSchema = z.object({
  from_wallet_id: z.uuid(),
  from_amount: positive("Enter how much you gave"),
  to_currency: currency,
  to_amount: positive("Enter how much you got"),
  date: cashDate,
  fee: optFee,
  fee_currency: optCurrency,
  note: optText(300),
  trip_id: optUuid,
  trip_country_id: optUuid,
  /** Record what the exchange cost against the market rate as a "Fees" expense. */
  record_fee: z.boolean().default(false),
});
export type ExchangeInputRaw = z.input<typeof exchangeSchema>;

export const cashEntrySchema = z.object({
  wallet_id: z.uuid(),
  type: z.enum(["received", "adjustment"]),
  date: cashDate,
  amount: z.coerce.number<number | string>().refine((n) => Number.isFinite(n), { error: () => tr("validation.amountRequired") }),
  note: optText(300),
});
export type CashEntryInput = z.input<typeof cashEntrySchema>;

export const cashTxPatchSchema = z
  .object({
    amount: z.coerce.number<number | string>().refine((n) => Number.isFinite(n), { error: () => tr("validation.amountRequired") }),
    date: cashDate,
    note: optText(300),
  })
  .partial()
  .strict();
export type CashTxPatch = z.input<typeof cashTxPatchSchema>;

export const memorySchema = z.object({
  trip_id: z.uuid({ error: () => tr("common.pickTrip") }),
  trip_country_id: optUuid,
  city_id: optUuid,
  place_id: optUuid,
  /** Needs migration 007. */
  itinerary_day_id: optUuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => tr("validation.pickDate") }),
  title: optText(160),
  body: optText(50000),
  mood: optText(16),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /** Needs migration 025. Empty = worked out from the date and the trip dates. */
  memory_type: z.union([z.enum(["before", "during", "after"]), z.literal("")]).nullish().transform((v) => v || null),
  is_private: z.boolean().optional(),
  /** Needs migration 029. Leaves the memory's quote, mood and photos out of the Year Recap. */
  exclude_from_recap: z.boolean().optional(),
  cover_photo_id: optUuid.optional(),
  /** Needs migration 026. A draft stays under Drafts on the Memories page and nowhere else. */
  is_draft: z.boolean().optional(),
});
export type MemoryInput = z.input<typeof memorySchema>;

export const documentSchema = z
  .object({
    title: z.string().trim().min(1, { error: () => tr("validation.titleRequired") }).max(160),
    type: z.enum(DOCUMENT_TYPES),
    trip_id: optUuid,
    trip_country_id: optUuid,
    issue_date: dateStr,
    expiry_date: dateStr,
    reference_no: optText(120),
    notes: optText(5000),
    sensitive: z.boolean().optional(),
    /** Insurance: insurer and 24/7 hotline (migration 030). Saved only for insurance documents. */
    insurer: optText(120).optional(),
    hotline: optText(40)
      .optional()
      .refine((v) => !v || /^\+?[\d\s\-()]{3,40}$/.test(v), { error: () => tr("errors.server.countryInfo.useDigitsSpacesAndDashes") }),
  })
  .superRefine(endAfterStart("issue_date", "expiry_date"));
export type DocumentInput = z.input<typeof documentSchema>;

export const settingsSchema = z.object({
  display_name: optText(80),
  base_currency: currency,
  theme: z.enum(["system", "light", "dark"]),
  /** Extra cash on top of what the plan needs, in percent. */
  exchange_margin: z.coerce.number<number | string>().min(0, "0–50%").max(50, "0–50%").optional(),
});

export const homeSchema = z.object({
  home_city: optText(160),
  home_lat: optNumber.refine((v) => v === null || (v >= -90 && v <= 90), { error: () => tr("validation.latitudeRange") }),
  home_lng: optNumber.refine((v) => v === null || (v >= -180 && v <= 180), { error: () => tr("validation.longitudeRange") }),
  home_timezone: timeZoneStr,
  passport_country: countryCode,
  birth_date: dateStr.optional(),
});
export type HomeInput = z.input<typeof homeSchema>;

/** Every field is optional: the Entry tab saves one field at a time, and unknown keys are refused. */
export const entryPatchSchema = z
  .object({
    requirement_type: z.enum(REQUIREMENT_TYPES),
    status: z.enum(ENTRY_STATUSES),
    allowed_stay_days: optNumber.refine((v) => v === null || (Number.isInteger(v) && v > 0), { error: () => tr("validation.allowedStayDays") }),
    apply_by: dateStr,
    applied_on: dateStr,
    valid_from: dateStr,
    valid_until: dateStr,
    fee: optNumber.refine((v) => v === null || v >= 0, { error: () => tr("validation.feeNegative") }),
    fee_currency: z
      .string()
      .nullish()
      .transform((v) => (v ? v : null))
      .pipe(currency.nullable()),
    official_url: z
      .string()
      .trim()
      .max(500)
      .nullish()
      .transform((v) => (v ? v : null))
      .refine((v) => !v || /^https?:\/\//i.test(v), { error: () => tr("validation.linkProtocol") }),
    notes: optText(5000),
    last_verified_on: dateStr,
    checklist: z.array(z.object({ id: z.string().min(1).max(64), label: z.string().trim().min(1).max(200), done: z.boolean() })).max(50),
    document_id: optUuid,
    validity_rule_months: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 24), { error: () => tr("validation.wholeMonths") }),
    validity_rule_from: z.enum(VALIDITY_RULE_FROM).nullish(),
    processing_days: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 365), { error: () => tr("errors.server.validation.processingTimeIs1To") }),
    application_ref: optText(120),
  })
  .partial()
  .strict();
export type EntryPatch = z.input<typeof entryPatchSchema>;

/** What the bulk bar on Visas & entry may set for many countries at once. */
export const entryBulkSchema = z
  .object({
    requirement_type: z.enum(REQUIREMENT_TYPES),
    status: z.enum(ENTRY_STATUSES),
    allowed_stay_days: entryPatchSchema.shape.allowed_stay_days.unwrap(),
    official_url: entryPatchSchema.shape.official_url.unwrap(),
    verify: z.literal(true),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { error: () => tr("validation.pickSomething") });
export type EntryBulkPatch = z.input<typeof entryBulkSchema>;

export const bookingSchema = z.object({
  trip_id: z.uuid({ error: () => tr("common.pickTrip") }),
  trip_country_id: optUuid,
  city_id: optUuid,
  document_id: optUuid,
  type: z.enum(BOOKING_TYPES),
  title: z.string().trim().min(1, { error: () => tr("validation.titleRequired") }).max(160),
  from_label: optText(160),
  to_label: optText(160),
  start_at: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
  end_at: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
  confirmation_no: optText(80),
  cost: optNumber,
  currency: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
  status: z.enum(BOOKING_STATUSES),
  add_expense: z.boolean().optional(),
  // 022_booking_details.sql
  start_tz: timeZoneStr.optional(),
  end_tz: timeZoneStr.optional(),
  from_city: optText(120).optional(),
  payment_status: z.enum(PAYMENT_STATUSES).optional(),
  amount_paid: optNumber.refine((v) => v === null || v >= 0, { error: () => tr("validation.amountRequired") }).optional(),
  payment_due: dateStr.optional(),
  free_cancel_until: z
    .string()
    .nullish()
    .transform((v) => (v ? v.slice(0, 16) : null))
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), { error: () => tr("errors.server.validation.enterTheFullDateAnd") })
    .optional(),
  notes: optText(5000).optional(),
  details: detailsSchema.optional(),
  /** Documents attached to the booking (uploaded ones are created first, then linked here). */
  attachment_ids: z.array(z.uuid()).max(50).optional(),
});
export type BookingInput = z.input<typeof bookingSchema>;
export type BookingOutput = z.output<typeof bookingSchema>;

export const countryReviewSchema = z.object({
  best_experience: optText(2000),
  best_food: optText(2000),
  overpriced: optText(2000),
  recommended_hotel: optText(500),
  enough_days: optNumber.refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 999), { error: () => tr("validation.wholeDays") }),
  return_again: z
    .enum(RETURN_AGAIN)
    .or(z.literal(""))
    .nullish()
    .transform((v) => (v ? v : null)),
  next_visit: z.array(z.string().trim().min(1).max(160)).max(100).default([]),
});
export type CountryReviewInput = z.input<typeof countryReviewSchema>;

export const photoMetaSchema = z.object({
  path: z.string().min(10).max(400),
  thumb_path: z.string().max(400).nullable(),
  /** The 1024 px copy; needs migration 025, left out before it. */
  medium_path: z.string().max(400).nullable().optional(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  taken_at: z.string().nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  caption: z.string().max(500).nullable().optional(),
});
export type PhotoMeta = z.infer<typeof photoMetaSchema>;

export { z };
