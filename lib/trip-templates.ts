/** The starting points offered by "New trip". They only fill the form; everything stays editable. */
import { addDays, getDay } from "date-fns";
import { daysBetween, isoDate, shiftIso, toDate } from "@/lib/dates";
import { BUILTIN_TEMPLATES } from "@/lib/packing-templates";
import type { ExpenseCategory } from "@/lib/types";

export type TemplateKey = "blank" | "weekend" | "twoweeks" | "copy";

export const TEMPLATES: { key: TemplateKey; label: string; hint: string; days: number | null }[] = [
  { key: "blank", label: "Blank", hint: "", days: null },
  { key: "weekend", label: "Weekend city break", hint: "Pick 1 country and add its city. 3 days are set for you.", days: 3 },
  { key: "twoweeks", label: "2-week multi-city", hint: "Pick 1 or 2 countries and add 3 cities. 14 days, a packing list and budget categories are set for you.", days: 14 },
  { key: "copy", label: "Copy from existing trip", hint: "Copies the stops, cities, itinerary and budget, starting a year later.", days: null },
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
