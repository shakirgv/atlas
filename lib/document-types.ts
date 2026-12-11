import { tr } from "@/lib/i18n";
/**
 * How each document type behaves: whether it expires or has to be recent, whether it is locked by default,
 * and whether its machine-readable zone can be read. Pure: server, browser and tests.
 */
import { differenceInCalendarDays } from "date-fns";
import { fmtDate, toDate } from "@/lib/dates";
import { spanText } from "@/lib/trip-status";
import type { DocumentType } from "@/lib/types";

/** "expires": counts down to the expiry date. "recency": counts up from the issue date (a statement goes stale). "none": neither. */
export type ExpiryBehavior = "expires" | "recency" | "none";

export type DocumentTypeRule = {
  expiry: ExpiryBehavior;
  /** For "recency": older than this many days gets a warning. */
  recentDays?: number;
  /** Locked by the PIN by default. Each document can opt out. */
  sensitive: boolean;
  /** Has a machine-readable zone (passports, ID cards, residence permits). */
  mrz: boolean;
};

export const DOCUMENT_TYPE_RULES: Record<DocumentType, DocumentTypeRule> = {
  passport: { expiry: "expires", sensitive: true, mrz: true },
  id: { expiry: "expires", sensitive: true, mrz: true },
  visa: { expiry: "expires", sensitive: true, mrz: false },
  ticket: { expiry: "none", sensitive: false, mrz: false },
  accommodation: { expiry: "none", sensitive: false, mrz: false },
  insurance: { expiry: "expires", sensitive: true, mrz: false },
  vaccination: { expiry: "expires", sensitive: true, mrz: false },
  driving_licence: { expiry: "expires", sensitive: true, mrz: false },
  residence_permit: { expiry: "expires", sensitive: true, mrz: true },
  student_id: { expiry: "expires", sensitive: true, mrz: false },
  // Embassies often ask for a statement from the last 30 days.
  bank_statement: { expiry: "recency", recentDays: 30, sensitive: true, mrz: false },
  invitation_letter: { expiry: "none", sensitive: false, mrz: false },
  admission_letter: { expiry: "none", sensitive: false, mrz: false },
  other: { expiry: "expires", sensitive: false, mrz: false },
};

export const ruleOf = (type: string): DocumentTypeRule => DOCUMENT_TYPE_RULES[type as DocumentType] ?? DOCUMENT_TYPE_RULES.other;

/** Green more than 6 months left, amber 90 days to 6 months, red under 90 days or expired. */
export const VALIDITY_GREEN_DAYS = 182;
export const VALIDITY_RED_DAYS = 90;

export type Validity = { level: "good" | "warning" | "danger" | "none"; text: string };

/** The line on a document's card. */
export function documentValidity(doc: { type: string; expiry_date: string | null; issue_date: string | null }, today: string): Validity {
  const rule = ruleOf(doc.type);
  const now = toDate(today)!;
  if (rule.expiry === "recency") {
    const issued = toDate(doc.issue_date);
    if (!issued) return { level: "none", text: tr("documents.validity.noIssueDate") };
    const age = differenceInCalendarDays(now, issued);
    const limit = rule.recentDays ?? 30;
    const ago = age <= 0 ? tr("documents.validity.issuedToday") : tr("documents.validity.issuedAgo", { count: age });
    return age > limit ? { level: "warning", text: tr("documents.validity.olderThan", { issued: ago, days: limit }) } : { level: "good", text: ago };
  }
  const expiry = toDate(doc.expiry_date);
  if (!expiry) return { level: "none", text: rule.expiry === "none" ? "" : tr("documents.noExpiry") };
  const left = differenceInCalendarDays(expiry, now);
  if (left < 0) return { level: "danger", text: tr("documents.expired", { date: fmtDate(doc.expiry_date) }) };
  if (left === 0) return { level: "danger", text: tr("documents.expiresToday") };
  const level = left < VALIDITY_RED_DAYS ? "danger" : left <= VALIDITY_GREEN_DAYS ? "warning" : "good";
  return { level, text: tr("documents.validity.validUntil", { date: fmtDate(doc.expiry_date), span: spanText(left) }) };
}
