import { tr } from "@/lib/i18n";
import { addMonths, differenceInCalendarDays } from "date-fns";

import { Ban, CircleCheck, CircleHelp, FileWarning, type LucideIcon, Send } from "lucide-react";
import { daysBetween, fmtDate, isoDate, shiftIso, toDate } from "@/lib/dates";
import { ENTRY_STATUSES, REQUIREMENT_TYPES, type EntryRequirement, type EntryStatus, type RequirementType } from "@/lib/types";
import { planningPrefs } from "@/lib/format";

/** Opened by "Check official sources" when I have not saved a link for the country yet. */
export const IATA_TRAVEL_CENTRE = "https://www.iatatravelcentre.com/";

export const REQUIREMENT_META: Record<RequirementType, { label: string }> = {
  not_checked: { get label() { return tr("entry.requirement.notChecked"); } },
  visa_free: { get label() { return tr("entry.requirement.visaFree"); } },
  e_visa: { get label() { return tr("entry.requirement.eVisa"); } },
  visa_on_arrival: { get label() { return tr("entry.requirement.onArrival"); } },
  visa_required: { get label() { return tr("entry.requirement.visaRequired"); } },
  other: { get label() { return tr("entry.requirement.other"); } },
};

export const ENTRY_STATUS_META: Record<EntryStatus, { label: string; icon: LucideIcon; tone: "good" | "info" | "warning" | "danger" | "muted" }> = {
  not_checked: { get label() { return tr("entry.requirement.notChecked"); }, icon: CircleHelp, tone: "muted" },
  not_needed: { get label() { return tr("entry.status.notNeeded"); }, icon: CircleCheck, tone: "good" },
  to_apply: { get label() { return tr("entry.status.toApply"); }, icon: FileWarning, tone: "warning" },
  applied: { get label() { return tr("entry.status.applied"); }, icon: Send, tone: "info" },
  approved: { get label() { return tr("entry.status.approved"); }, icon: CircleCheck, tone: "good" },
  rejected: { get label() { return tr("entry.status.rejected"); }, icon: Ban, tone: "danger" },
};

export function requirementType(v: string | null | undefined): RequirementType {
  return (REQUIREMENT_TYPES as readonly string[]).includes(v ?? "") ? (v as RequirementType) : "not_checked";
}

export function entryStatus(v: string | null | undefined): EntryStatus {
  return (ENTRY_STATUSES as readonly string[]).includes(v ?? "") ? (v as EntryStatus) : "not_checked";
}

export type ChecklistItem = { id: string; label: string; done: boolean };

const STARTER: Record<string, string> = {
  get passport() { return tr("entry.checklistDefaults.passportValid"); },
  get photo() { return tr("entry.checklistDefaults.photo"); },
  get accommodation() { return tr("entry.checklistDefaults.accommodation"); },
  get ticket() { return tr("entry.checklistDefaults.ticket"); },
  get funds() { return tr("entry.checklistDefaults.funds"); },
  get insurance() { return tr("entry.checklistDefaults.insurance"); },
  get vaccination() { return tr("entry.checklistDefaults.vaccination"); },
};

const STARTER_BY_TYPE: Record<RequirementType, string[]> = {
  not_checked: ["passport"],
  visa_free: ["passport", "ticket"],
  e_visa: ["passport", "photo", "accommodation", "ticket", "funds", "insurance"],
  visa_on_arrival: ["passport", "photo", "ticket", "funds"],
  visa_required: ["passport", "photo", "accommodation", "ticket", "funds", "insurance", "vaccination"],
  other: ["passport"],
};

/** Editable starting point, per requirement type. It holds no rule about any country. */
export function starterChecklist(type: RequirementType): ChecklistItem[] {
  return STARTER_BY_TYPE[type].map((key) => ({ id: `starter-${key}`, label: STARTER[key]!, done: false }));
}

export function parseChecklist(json: unknown): ChecklistItem[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const o = x as Partial<ChecklistItem> | null;
    return o && typeof o.id === "string" && typeof o.label === "string" ? [{ id: o.id, label: o.label, done: Boolean(o.done) }] : [];
  });
}

/** Suggestion only, never applied by itself: apply a month before arrival for visas that need processing. */
export function suggestedApplyBy(type: RequirementType, arrive: string | null | undefined) {
  return arrive && (type === "e_visa" || type === "visa_required") ? shiftIso(arrive, -30) : null;
}

/** Requirement types that need an application before the trip. */
export const needsApplication = (type: RequirementType | string | null | undefined) => type === "e_visa" || type === "visa_required";
/** Days of slack added to the processing time, for a delay or a request for more papers. */
export const APPLY_BUFFER_DAYS = 14;
/** Apply-by reminders start this many days before the date (Heads-up and the table). */
export const APPLY_REMIND_DAYS = 30;

/** "Apply by" worked out from the processing time: arrival − processing days − 14 days. */
export function applyByFromProcessing(type: RequirementType | string | null | undefined, arrive: string | null | undefined, processingDays: number | null | undefined) {
  return arrive && processingDays && needsApplication(type) ? shiftIso(arrive, -(processingDays + planningPrefs().visaBufferDays)) : null;
}

/** The apply-by date that counts: the one I typed, else the one from the processing time. */
export function effectiveApplyBy(req: Pick<EntryFacts, "apply_by" | "requirement_type" | "processing_days"> | null | undefined, arrive: string | null | undefined) {
  return req?.apply_by ?? applyByFromProcessing(req?.requirement_type, arrive, req?.processing_days);
}

export type EntryWarning = { id: "stay" | "apply_by" | "not_checked" | "recheck" | "validity" | "passport" | "rejected"; level: "danger" | "warning" | "info"; label: string };

/** The fields the warning rules read. A country without a saved row behaves like the defaults. */
export type EntryFacts = Partial<Pick<EntryRequirement, "status" | "requirement_type" | "allowed_stay_days" | "apply_by" | "valid_from" | "valid_until" | "last_verified_on" | "checklist" | "validity_rule_months" | "validity_rule_from" | "validity_rule_passport" | "processing_days" | "draft_source">>;

const RANK = { danger: 0, warning: 1, info: 2 } as const;
const days = (from: string, to: string) => differenceInCalendarDays(toDate(to)!, toDate(from)!);

/** The passport that counts is the one expiring last; a renewed passport replaces the old one. */
export function latestPassport<T extends { type: string; expiry_date: string | null }>(documents: T[]): T | null {
  return documents.filter((d) => d.type === "passport" && d.expiry_date).sort((a, b) => a.expiry_date!.localeCompare(b.expiry_date!)).at(-1) ?? null;
}

export function latestPassportExpiry(documents: { type: string; expiry_date: string | null }[]) {
  return latestPassport(documents)?.expiry_date ?? null;
}

/** A recorded validity rule binds only the passport it was checked for. Another passport may face different rules. */
export function validityRuleApplies(req: EntryFacts | null | undefined, passportCountry: string | null | undefined) {
  const recorded = req?.validity_rule_passport?.trim().toUpperCase();
  return Boolean(req?.validity_rule_months && recorded && recorded === passportCountry?.trim().toUpperCase());
}

export type PassportProblem = { level: "danger"; label: string };

/**
 * What the passport's expiry date means for this stay. Dates alone settle whether it lapses before or during the stay.
 * Any window beyond that is a rule of the destination, so it is only checked once one has been recorded for this passport.
 */
export function passportProblem(req: EntryFacts | null | undefined, ctx: { arrive: string | null; depart: string | null; today: string; passportExpiry?: string | null; passportCountry?: string | null }): PassportProblem | null {
  const { arrive, depart, today, passportExpiry, passportCountry } = ctx;
  const end = depart ?? arrive;
  if (!passportExpiry || !arrive || !end || end < today) return null;
  if (passportExpiry < arrive) return { level: "danger", label: tr("entry.warnings.expiresBefore") };
  if (passportExpiry < end) return { level: "danger", label: tr("entry.warnings.expiresDuring") };
  if (validityRuleApplies(req, passportCountry)) {
    const months = req!.validity_rule_months!;
    const from = req!.validity_rule_from === "arrival" ? arrive : end;
    if (passportExpiry < isoDate(addMonths(toDate(from)!, months))) return { level: "danger", label: tr("entry.warnings.validityRule", { months }) };
  }
  return null;
}

/** Rules checked more than this many days before departure are checked again once departure is this close. */
export const REVERIFY_BEFORE_DEPARTURE = 30;
/** Rules checked longer ago than this are always checked again, within 180 days of arrival. */
export const REVERIFY_MAX_AGE = 60;

/**
 * Entry rules go stale: re-verify when the last check is older than 60 days, or when departure is
 * within 30 days and the last check was more than 30 days before it. Never verified counts as stale.
 */
export function needsReverify(lastVerified: string | null | undefined, arrive: string | null, today: string) {
  if (!arrive) return false;
  const arriveIn = days(today, arrive);
  if (arriveIn < 0 || arriveIn > 180) return false;
  if (!lastVerified) return true;
  if (days(lastVerified, today) > REVERIFY_MAX_AGE) return true;
  return arriveIn <= REVERIFY_BEFORE_DEPARTURE && days(lastVerified, arrive) > REVERIFY_BEFORE_DEPARTURE;
}

export function entryWarnings(req: EntryFacts | null | undefined, ctx: { arrive: string | null; depart: string | null; today: string; passportExpiry?: string | null; passportCountry?: string | null }): EntryWarning[] {
  const { arrive, depart, today } = ctx;
  const end = depart ?? arrive;
  // A finished stay has nothing left to warn about.
  if (end && end < today) return [];
  const status = entryStatus(req?.status);
  const arriveIn = arrive ? days(today, arrive) : null;
  const upcoming = arriveIn !== null && arriveIn >= 0;
  const out: EntryWarning[] = [];

  const allowed = req?.allowed_stay_days;
  const planned = daysBetween(arrive, depart);
  if (allowed && planned > allowed) out.push({ id: "stay", level: "danger", label: tr("lib.entry.plannedAllowed", { days: tr("units.days", { count: planned }), allowed }) });

  if (status === "rejected" && upcoming) out.push({ id: "rejected", level: "danger", label: tr("entry.warnings.rejected") });

  const applyBy = effectiveApplyBy(req, arrive);
  if (status === "to_apply" && applyBy && upcoming) {
    const left = days(today, applyBy);
    if (left < 0) out.push({ id: "apply_by", level: "danger", label: tr("entry.warnings.applyByPassed", { date: fmtDate(applyBy, "dd MMM") }) });
    else if (left <= APPLY_REMIND_DAYS) out.push({ id: "apply_by", level: "warning", label: left === 0 ? tr("entry.warnings.applyToday") : tr("entry.warnings.applyBy", { date: fmtDate(applyBy, "dd MMM") }) });
  }

  if (status === "not_checked" && upcoming && arriveIn <= 120) out.push({ id: "not_checked", level: "warning", label: tr("entry.warnings.notCheckedArriving", { days: arriveIn }) });

  // An approved visa is already in hand, so asking to re-check the rules is only noise.
  if (status !== "approved" && status !== "not_checked" && upcoming && needsReverify(req?.last_verified_on, arrive, today)) {
    out.push({ id: "recheck", level: "warning", label: tr("entry.warnings.recheck") });
  }

  // Visa-free entry has no visa window. Dates left from before the type changed are folded away, so they don't count.
  if (requirementType(req?.requirement_type) !== "visa_free" && arrive && end && ((req?.valid_from && req.valid_from > arrive) || (req?.valid_until && req.valid_until < end))) {
    out.push({ id: "validity", level: "danger", label: tr("entry.warnings.visaNotCover") });
  }

  const passport = passportProblem(req, ctx);
  if (passport) out.push({ id: "passport", level: passport.level, label: tr("entry.warnings.passport", { problem: passport.label }) });

  return out.sort((a, b) => RANK[a.level] - RANK[b.level]);
}

/** Green "Ready": nothing more to do, with a clean checklist and no danger or warning open. */
export function isEntryReady(req: EntryFacts | null | undefined, warnings: EntryWarning[]) {
  // A draft copied from an unverified suggestion is never Ready, whatever it says.
  if (req?.draft_source) return false;
  const status = entryStatus(req?.status);
  if (status !== "not_needed" && status !== "approved") return false;
  if (parseChecklist(req?.checklist).some((i) => !i.done)) return false;
  return !warnings.some((w) => w.level !== "info");
}

export type EntryRow = {
  tripCountryId: string;
  /** Empty for rows built before trips were known (old callers and tests). */
  tripId: string;
  /** A country of a dream trip: hidden by default on Visas & entry and never on the Heads-up. */
  dream: boolean;
  /** Where the country sits in its trip's route, for sorting by dates in route order. */
  order: number;
  code: string;
  name: string;
  flag: string;
  tripTitle: string;
  arrive: string | null;
  depart: string | null;
  type: RequirementType;
  status: EntryStatus;
  allowedStay: number | null;
  lastVerified: string | null;
  /** Typed, or worked out from the processing time. */
  applyBy: string | null;
  /** Copied from an unverified suggestion and not verified since. */
  draft: boolean;
  /** The visa or permit document linked on the Entry tab. */
  documentId?: string | null;
  warnings: EntryWarning[];
  ready: boolean;
};

type CountryLite = { id: string; trip_id?: string; order_index?: number | null; code: string; name: string; flag: string; trip_title: string; arrive_date: string | null; depart_date: string | null };
type RowFacts = EntryFacts & { trip_country_id: string; document_id?: string | null };

/** One row per trip country, most urgent first, then by arrival date. */
export function entryOverview(countries: CountryLite[], entries: RowFacts[], ctx: { today: string; passportExpiry: string | null; passportCountry?: string | null; dreamTripIds?: ReadonlySet<string> }): EntryRow[] {
  const rows = countries.map((c): EntryRow => {
    const req = entries.find((e) => e.trip_country_id === c.id) ?? null;
    const warnings = entryWarnings(req, { arrive: c.arrive_date, depart: c.depart_date, ...ctx });
    return {
      tripCountryId: c.id,
      tripId: c.trip_id ?? "",
      dream: Boolean(c.trip_id && ctx.dreamTripIds?.has(c.trip_id)),
      order: c.order_index ?? 0,
      code: c.code,
      name: c.name,
      flag: c.flag,
      tripTitle: c.trip_title,
      arrive: c.arrive_date,
      depart: c.depart_date,
      type: requirementType(req?.requirement_type),
      status: entryStatus(req?.status),
      allowedStay: req?.allowed_stay_days ?? null,
      lastVerified: req?.last_verified_on ?? null,
      applyBy: entryStatus(req?.status) === "to_apply" ? effectiveApplyBy(req, c.arrive_date) : null,
      draft: Boolean(req?.draft_source),
      documentId: req?.document_id ?? null,
      warnings,
      ready: isEntryReady(req, warnings),
    };
  });
  const urgency = (r: EntryRow) => (r.warnings[0] ? RANK[r.warnings[0].level] : r.ready ? 4 : 3);
  return rows.sort((a, b) => urgency(a) - urgency(b) || (a.arrive ?? "9999").localeCompare(b.arrive ?? "9999", "en"));
}

/** The warnings a row shows itself. The passport's problem is one banner above the table, not a chip on every row. */
export const rowWarnings = (r: Pick<EntryRow, "warnings">) => r.warnings.filter((w) => w.id !== "passport");
export const passportWarningOf = (r: Pick<EntryRow, "warnings">) => r.warnings.find((w) => w.id === "passport") ?? null;

export type EntryDisplayStatus = "ready" | "to_apply" | "applied" | "approved" | "rejected" | "not_needed" | "attention" | "not_checked";

/** One status per row, so "Not checked" is never said twice: the Requirement column then shows "—". */
export function entryDisplayStatus(r: Pick<EntryRow, "status" | "warnings" | "ready">): EntryDisplayStatus {
  if (r.status === "not_checked") return "not_checked";
  if (rowWarnings(r).some((w) => w.level !== "info")) return "attention";
  if (r.ready) return "ready";
  return r.status;
}

export const needsAttention = (r: Pick<EntryRow, "status" | "warnings" | "ready">) => entryDisplayStatus(r) === "attention";

/** "Visa free · 90 days", "e-Visa", or "—" when the rules aren't checked yet. */
export function requirementText(r: Pick<EntryRow, "type" | "allowedStay">) {
  if (r.type === "not_checked") return "—";
  const label = REQUIREMENT_META[r.type].label;
  return r.allowedStay ? `${label} · ${tr("units.days", { count: r.allowedStay })}` : label;
}

/** Statuses in the order an application moves through them. */
export const APPLICATION_FLOW: readonly EntryStatus[] = ["to_apply", "applied", "approved"];

/**
 * The passport to link on the Entry tab: the only valid one, or the one that expires last when
 * there are several. Valid means not expired by the end of the stay (or today, without dates).
 */
export function passportToLink<T extends { id: string; type: string; expiry_date: string | null }>(documents: T[], until: string): { doc: T; several: boolean } | null {
  const valid = documents.filter((d) => d.type === "passport" && (!d.expiry_date || d.expiry_date >= until));
  if (!valid.length) return null;
  const doc = [...valid].sort((a, b) => (a.expiry_date ?? "9999").localeCompare(b.expiry_date ?? "9999")).at(-1)!;
  return { doc, several: valid.length > 1 };
}
