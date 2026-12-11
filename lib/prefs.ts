import { tr } from "@/lib/i18n";
import { z } from "zod";
import { DEFAULT_VISIT_MINUTES } from "@/lib/visit-defaults";

/**
 * Preferences kept in settings.prefs (JSON, added by 028_settings.sql): units & formats, planning defaults,
 * notifications and the backup reminder. Every value has a default, and a stored object that is missing
 * keys or holds old ones still parses, so a new preference never breaks an old row.
 */

/** "auto" follows the interface language ("8 Dec 2026" in English, "08.12.2026" in az, ru and tr). */
export const DATE_FORMATS = ["auto", "dmy", "mdy", "ymd", "text"] as const;
export const TIME_FORMATS = ["24h", "12h"] as const;
/** "auto" follows the interface language (1,234.5 in English, 1 234,5 in Russian). */
export const NUMBER_FORMATS = ["auto", "en", "eu"] as const;

export const NOTIFY_TYPES = ["checkin", "free_cancel", "payment_due", "packing", "document_expiry", "visa_apply_by", "budget_over", "memory_prompt", "on_this_day", "language_practice", "jetlag", "public_holidays", "event_reminders"] as const;
export type NotifyType = (typeof NOTIFY_TYPES)[number];

export const NOTIFY_META: Record<NotifyType, { label: string; hint: string; timing?: { label: string; unit: "days" | "list"; min: number; max: number } }> = {
  checkin: { get label() { return tr("settings.notifications.typeLabels.checkin"); }, get hint() { return tr("settings.notifications.typeHints.checkin"); } },
  free_cancel: { get label() { return tr("settings.notifications.typeLabels.free_cancel"); }, get hint() { return tr("settings.notifications.typeHints.free_cancel"); }, timing: { get label() { return tr("settings.notifications.daysBefore"); }, unit: "days", min: 1, max: 30 } },
  payment_due: { get label() { return tr("settings.notifications.typeLabels.payment_due"); }, get hint() { return tr("settings.notifications.typeHints.payment_due"); }, timing: { get label() { return tr("settings.notifications.daysBefore"); }, unit: "days", min: 1, max: 30 } },
  packing: { get label() { return tr("settings.notifications.typeLabels.packing"); }, get hint() { return tr("settings.notifications.typeHints.packing"); } },
  document_expiry: { get label() { return tr("settings.notifications.typeLabels.document_expiry"); }, get hint() { return tr("settings.notifications.typeHints.document_expiry"); }, timing: { get label() { return tr("settings.notifications.daysBefore"); }, unit: "list", min: 1, max: 365 } },
  visa_apply_by: { get label() { return tr("settings.notifications.typeLabels.visa_apply_by"); }, get hint() { return tr("settings.notifications.typeHints.visa_apply_by"); }, timing: { get label() { return tr("settings.notifications.daysBefore"); }, unit: "days", min: 1, max: 60 } },
  budget_over: { get label() { return tr("settings.notifications.typeLabels.budget_over"); }, get hint() { return tr("settings.notifications.typeHints.budget_over"); } },
  memory_prompt: { get label() { return tr("settings.planning.memoryPrompt"); }, get hint() { return tr("settings.notifications.typeHints.memory_prompt"); } },
  on_this_day: { get label() { return tr("dashboard.onThisDay"); }, get hint() { return tr("settings.notifications.typeHints.on_this_day"); } },
  language_practice: { get label() { return tr("settings.notifications.typeLabels.language_practice"); }, get hint() { return tr("settings.notifications.typeHints.language_practice"); } },
  jetlag: { get label() { return tr("settings.notifications.typeLabels.jetlag"); }, get hint() { return tr("settings.notifications.typeHints.jetlag"); } },
  public_holidays: { get label() { return tr("settings.notifications.typeLabels.public_holidays"); }, get hint() { return tr("settings.notifications.typeHints.public_holidays"); } },
  event_reminders: { get label() { return tr("settings.notifications.typeLabels.event_reminders"); }, get hint() { return tr("settings.notifications.typeHints.event_reminders"); } },
};

export const RECAP_SPEEDS = ["slow", "normal", "fast"] as const;
export type RecapSpeed = (typeof RECAP_SPEEDS)[number];
export const RECAP_FEATURED_MIN = 1;
export const RECAP_FEATURED_MAX = 6;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: () => tr("validation.timeFormat") });

const notifySchema = z.object({
  on: z.boolean().default(true),
  headsUp: z.boolean().default(true),
  /** Hours or days before, depending on the type. */
  lead: z.number().int().min(1).max(365).optional(),
  /** Document expiry: several days before. */
  leads: z.array(z.number().int().min(1).max(365)).max(5).optional(),
  /** Language practice: the time of day. */
  at: time.optional(),
});
export type NotifyPref = z.infer<typeof notifySchema>;

export const NOTIFY_DEFAULTS: Record<NotifyType, NotifyPref> = {
  checkin: { on: true, headsUp: true },
  free_cancel: { on: true, headsUp: true, lead: 3 },
  payment_due: { on: true, headsUp: true, lead: 7 },
  packing: { on: true, headsUp: true },
  document_expiry: { on: true, headsUp: true, leads: [90, 30, 7] },
  visa_apply_by: { on: true, headsUp: true, lead: 7 },
  budget_over: { on: true, headsUp: true },
  memory_prompt: { on: true, headsUp: true },
  on_this_day: { on: true, headsUp: true },
  language_practice: { on: false, headsUp: false, at: "20:00" },
  jetlag: { on: true, headsUp: false },
  public_holidays: { on: true, headsUp: true },
  event_reminders: { on: true, headsUp: true },
};

/** Settings → Safety: people at home to call in an emergency. */
export const MAX_EMERGENCY_CONTACTS = 10;
export const MAX_CUSTOM_CLOCKS = 3;

const contactSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1, { error: () => tr("errors.server.prefs.enterAName") }).max(80),
  relation: z.string().trim().max(60).default(""),
  phone: z.string().trim().min(3, { error: () => tr("errors.server.prefs.enterAPhoneNumber") }).max(40).regex(/^\+?[\d\s\-()]{3,40}$/, { error: () => tr("errors.server.countryInfo.useDigitsSpacesAndDashes") }),
  whatsapp: z.boolean().default(false),
  telegram: z.string().trim().max(40).regex(/^@?[A-Za-z0-9_]{0,40}$/, { error: () => tr("errors.server.prefs.useATelegramUsernameLike") }).default(""),
});
export type EmergencyContact = z.infer<typeof contactSchema>;
export const emergencyContactSchema = contactSchema;

const clockSchema = z.object({ tz: z.string().min(1).max(64), label: z.string().trim().max(60) });
export type ClockZone = z.infer<typeof clockSchema>;

export const prefsSchema = z.object({
  units: z
    .object({
      date: z.enum(DATE_FORMATS).default("auto"),
      time: z.enum(TIME_FORMATS).default("24h"),
      distance: z.enum(["km", "mi"]).default("km"),
      temperature: z.enum(["c", "f"]).default("c"),
      weekStart: z.union([z.literal(0), z.literal(1)]).default(1),
      number: z.enum(NUMBER_FORMATS).default("auto"),
    })
    .prefault({}),
  planning: z
    .object({
      showDreamTrips: z.boolean().default(false),
      checkIn: time.default("14:00"),
      checkOut: time.default("12:00"),
      visitMinutes: z.record(z.string(), z.number().int().min(5).max(1440)).default(DEFAULT_VISIT_MINUTES as Record<string, number>),
      /** Null turns the daily memory prompt off. */
      memoryPromptTime: time.nullable().default("19:00"),
      packingDays: z.number().int().min(0).max(30).default(3),
      visaBufferDays: z.number().int().min(0).max(90).default(14),
    })
    .prefault({}),
  notify: z
    .object(Object.fromEntries(NOTIFY_TYPES.map((t) => [t, notifySchema.default(NOTIFY_DEFAULTS[t])])) as Record<NotifyType, z.ZodDefault<typeof notifySchema>>)
    .prefault({}),
  quiet: z.object({ on: z.boolean().default(false), start: time.default("23:00"), end: time.default("08:00") }).prefault({}),
  backupReminder: z.enum(["off", "monthly", "weekly"]).default("off"),
  /** The jet lag planner's sleep profile. */
  sleep: z.object({ bed: time.default("23:30"), wake: time.default("07:30"), adapt: z.enum(["normal", "slow"]).default("normal") }).prefault({}),
  safety: z.object({ contacts: z.array(contactSchema).max(MAX_EMERGENCY_CONTACTS).default([]) }).prefault({}),
  /** Up to 3 extra zones for the world clocks (home, the current and the next city are added on their own). */
  clocks: z.object({ zones: z.array(clockSchema).max(MAX_CUSTOM_CLOCKS).default([]) }).prefault({}),
  /** SOS: the lost-passport checklist's ticks, per trip. */
  sos: z.object({ checklists: z.record(z.string(), z.record(z.string(), z.boolean())).default({}) }).prefault({}),
  /** Settings → Year recap. Money and the dream-trips slide stay out unless turned on here. */
  recap: z
    .object({
      includeMoney: z.boolean().default(false),
      includeDreams: z.boolean().default(false),
      /** The Flights slide, from the flight log: shown when the year has logged flights. */
      includeFlights: z.boolean().default(true),
      /** The Food slide, from the Food log: shown when the year has tried dishes. Only my own dish photos. */
      includeFood: z.boolean().default(true),
      featuredPhotos: z.number().int().min(RECAP_FEATURED_MIN).max(RECAP_FEATURED_MAX).default(6),
      speed: z.enum(RECAP_SPEEDS).default("normal"),
    })
    .prefault({}),
});
export type Prefs = z.infer<typeof prefsSchema>;
export type UnitPrefs = Prefs["units"];
export type RecapPrefs = Prefs["recap"];

export const DEFAULT_PREFS: Prefs = prefsSchema.parse({});

/** Reads whatever is stored; a broken value falls back to the defaults, key by key where possible. */
export function readPrefs(raw: unknown): Prefs {
  const parsed = prefsSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_PREFS)) {
    const one = prefsSchema.shape[key as keyof Prefs].safeParse(obj[key]);
    out[key] = one.success ? one.data : DEFAULT_PREFS[key as keyof Prefs];
  }
  return out as Prefs;
}

/** Deep-merges a patch into prefs (one level for sections, two for notify types). */
export function mergePrefs(base: Prefs, patch: PrefsPatch): Prefs {
  const next = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const current = (base as Record<string, unknown>)[k] as Record<string, unknown>;
      const merged: Record<string, unknown> = { ...current };
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        merged[k2] = k === "notify" && v2 && typeof v2 === "object" && !Array.isArray(v2) ? { ...(current[k2] as object), ...(v2 as object) } : v2;
      }
      next[k] = merged;
    } else next[k] = v;
  }
  return readPrefs(next);
}

export type PrefsPatch = {
  units?: Partial<Prefs["units"]>;
  planning?: Partial<Prefs["planning"]>;
  notify?: Partial<Record<NotifyType, Partial<NotifyPref>>>;
  quiet?: Partial<Prefs["quiet"]>;
  backupReminder?: Prefs["backupReminder"];
  recap?: Partial<Prefs["recap"]>;
  sleep?: Partial<Prefs["sleep"]>;
  safety?: Partial<Prefs["safety"]>;
  clocks?: Partial<Prefs["clocks"]>;
  sos?: Partial<Prefs["sos"]>;
};

/** Whether `now` (HH:MM) falls inside quiet hours that may cross midnight. */
export function inQuietHours(quiet: Prefs["quiet"], hhmm: string) {
  if (!quiet.on || quiet.start === quiet.end) return false;
  return quiet.start < quiet.end ? hhmm >= quiet.start && hhmm < quiet.end : hhmm >= quiet.start || hhmm < quiet.end;
}
