import { tr } from "@/lib/i18n";
/** The starting points offered by "New trip". They only fill the form; everything stays editable. */
import { addDays, getDay } from "date-fns";
import { daysBetween, isoDate, shiftIso, toDate } from "@/lib/dates";
import { BUILTIN_TEMPLATES } from "@/lib/packing-templates";
import type { ExpenseCategory } from "@/lib/types";

export type TemplateKey = "blank" | "weekend" | "twoweeks" | "copy";

export const TEMPLATES: { key: TemplateKey; label: string; hint: string; days: number | null }[] = [
  { key: "blank", get label() { return tr("trips.templates.blank"); }, hint: "", days: null },
  { key: "weekend", get label() { return tr("trips.templates.weekend"); }, get hint() { return tr("trips.templates.weekendHint"); }, days: 3 },
  { key: "twoweeks", get label() { return tr("trips.templates.multiCity"); }, get hint() { return tr("trips.templates.multiCityHint"); }, days: 14 },
  { key: "copy", get label() { return tr("trips.templates.copyExisting"); }, get hint() { return tr("trips.templates.copyExistingHint"); }, days: null },
];

export const BUDGET_CATEGORIES: ExpenseCategory[] = ["flights", "accommodation", "food", "transport", "activities"];

export const defaultPacking = () => BUILTIN_TEMPLATES.filter((t) => t.name === "Essentials" || t.name.startsWith("Clothes")).flatMap((t) => t.items);

/**
 * Dates of the given length: from the start already chosen, else from a Friday at least two weeks out
 * (a weekend break) so the form has something sensible to change.
 */
export function templateDates(days: number, chosenStart: string, today: string) {
  let start = chosenStart;
  if (!start) {
    const soon = addDays(toDate(today)!, 14);
    start = isoDate(addDays(soon, (5 - getDay(soon) + 7) % 7));
  }
  const end = shiftIso(start, days - 1);
  return { start, end, days: daysBetween(start, end) };
}
