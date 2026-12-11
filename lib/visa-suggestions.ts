import { tr } from "@/lib/i18n";
/**
 * Unverified visa suggestions from a bundled snapshot of the open passport-index-dataset
 * (MIT licence, see lib/data/visa-suggestions-LICENSE.txt). Only the Azerbaijani passport is bundled.
 *
 * A suggestion is a hint, never data: it is shown in grey, is never saved as verified, and never makes a
 * country Ready. "Use as draft" copies it into the form, where it still needs an official source and
 * "Mark as verified". Pure: server, browser and tests.
 */
import snapshot from "@/lib/data/visa-suggestions-az.json";
import { fmtDate } from "@/lib/dates";
import { REQUIREMENT_META } from "@/lib/entry";
import type { RequirementType } from "@/lib/types";

export const SUGGESTION_SNAPSHOT_DATE = snapshot.snapshot;
export const SUGGESTION_PASSPORTS: readonly string[] = [snapshot.passport];

export type VisaSuggestion = { type: RequirementType; days: number | null; snapshot: string };

/** The dataset's words, as Atlas's requirement types. "eta" is an electronic authorisation, applied for online like an e-Visa. */
export function parseSuggestion(raw: string | undefined): Omit<VisaSuggestion, "snapshot"> | null {
  const v = raw?.trim().toLowerCase();
  if (!v) return null;
  if (/^\d+$/.test(v)) return Number(v) > 0 ? { type: "visa_free", days: Number(v) } : null;
  if (v === "visa free") return { type: "visa_free", days: null };
  if (v === "visa on arrival") return { type: "visa_on_arrival", days: null };
  if (v === "e-visa" || v === "eta") return { type: "e_visa", days: null };
  if (v === "visa required") return { type: "visa_required", days: null };
  return null;
}

const REQUIREMENTS = snapshot.requirements as Record<string, string>;

/** Null when suggestions are off, the passport isn't bundled, or the dataset says nothing usable. */
export function visaSuggestion(passportCountry: string | null | undefined, destination: string | null | undefined, enabled = true): VisaSuggestion | null {
  const from = passportCountry?.trim().toUpperCase();
  const to = destination?.trim().toUpperCase();
  if (!enabled || !from || !to || from === to || !SUGGESTION_PASSPORTS.includes(from)) return null;
  const parsed = parseSuggestion(REQUIREMENTS[to]);
  return parsed ? { ...parsed, snapshot: SUGGESTION_SNAPSHOT_DATE } : null;
}

/** "Visa free · 90 days". */
export function suggestionText(s: Pick<VisaSuggestion, "type" | "days">) {
  const label = REQUIREMENT_META[s.type].label;
  return s.days ? `${label} · ${tr("units.days", { count: s.days })}` : label;
}

/** "Suggested (unverified, data from 18 Feb 2026)". */
export const suggestionSourceText = (s: Pick<VisaSuggestion, "snapshot">) => tr("entry.visaSuggestion.source", { date: fmtDate(s.snapshot) });
