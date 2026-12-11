import { tr } from "@/lib/i18n";
/**
 * Packing templates: the built-in ones and the user's own (packing_templates table), their items, and the
 * conditions that make one "Recommended for this trip". Pure: server, browser and tests.
 */
import { z } from "zod";
import { BUILTIN_CATEGORIES } from "@/lib/packing";

export const templateItemSchema = z.object({
  label: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(1).max(999).optional(),
});
export type TemplateItem = z.infer<typeof templateItemSchema>;

/** Trip types a template can ask for. Each is worked out from the trip itself. */
export const TRIP_TYPES = ["solo", "with_others", "short", "long", "multi_country"] as const;
export type TripType = (typeof TRIP_TYPES)[number];
export const TRIP_TYPE_LABEL: Record<TripType, string> = {
  solo: "Solo",
  with_others: "With others",
  get short() { return tr("packing.templateTools.tripTypes.short"); },
  get long() { return tr("lib.packingTemplates.long2WeeksMore"); },
  multi_country: "Several countries",
};

/** Every field is optional; a template with none is never recommended. All set fields must hold. */
export const templateConditionsSchema = z.object({
  /** Coldest typical low of the trip is below this, °C. */
  min_below: z.number().min(-60).max(60).nullish(),
  /** Warmest typical high of the trip is above this, °C. */
  max_above: z.number().min(-60).max(60).nullish(),
  /** The trip lasts at least this many days. */
  min_days: z.number().int().min(1).max(365).nullish(),
  /** The trip visits at least one of these countries (ISO codes). */
  countries: z.array(z.string().length(2)).max(50).nullish(),
  trip_types: z.array(z.enum(TRIP_TYPES)).max(TRIP_TYPES.length).nullish(),
});
export type TemplateConditions = z.infer<typeof templateConditionsSchema>;

/** Bad stored conditions mean "no conditions", never an error. */
export function parseConditions(json: unknown): TemplateConditions {
  const r = templateConditionsSchema.safeParse(json ?? {});
  return r.success ? r.data : {};
}

/** Bad stored items are dropped one by one. An item without a quantity reads its quantity from the name. */
export function parseTemplateItems(json: unknown): TemplateItem[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const r = templateItemSchema.safeParse(x);
    return r.success ? [r.data] : [];
  });
}

export const hasConditions = (c: TemplateConditions) =>
  c.min_below != null || c.max_above != null || c.min_days != null || Boolean(c.countries?.length) || Boolean(c.trip_types?.length);

/** What a trip offers to the conditions. Temperatures are null while the climate is loading or unknown. */
export type TripFacts = { minTemp: number | null; maxTemp: number | null; days: number | null; countries: string[]; tripTypes: TripType[] };

export function tripTypesOf(t: { travellers: number | null; days: number | null; countries: number }): TripType[] {
  const out: TripType[] = [];
  if (t.travellers === 1) out.push("solo");
  if (t.travellers !== null && t.travellers > 1) out.push("with_others");
  if (t.days !== null && t.days <= 4) out.push("short");
  if (t.days !== null && t.days >= 14) out.push("long");
  if (t.countries > 1) out.push("multi_country");
  return out;
}

export function templateMatches(c: TemplateConditions, f: TripFacts): boolean {
  if (!hasConditions(c)) return false;
  if (c.min_below != null && (f.minTemp === null || !(f.minTemp < c.min_below))) return false;
  if (c.max_above != null && (f.maxTemp === null || !(f.maxTemp > c.max_above))) return false;
  if (c.min_days != null && (f.days === null || f.days < c.min_days)) return false;
  if (c.countries?.length && !c.countries.some((x) => f.countries.includes(x.toUpperCase()))) return false;
  if (c.trip_types?.length && !c.trip_types.some((x) => f.tripTypes.includes(x))) return false;
  return true;
}

export type Template = { id?: string; name: string; items: TemplateItem[]; conditions: TemplateConditions; builtin?: boolean };

const items = (rows: [string, string, number?][]): TemplateItem[] => rows.map(([label, category, quantity]) => (quantity ? { label, category, quantity } : { label, category }));

/** Built-in, reusable templates. Users can also save their own. */
export const BUILTIN_TEMPLATES: Template[] = [
  {
    get name() { return tr("packing.templates.essentials"); },
    builtin: true,
    conditions: {},
    items: items([
      ["Passport", "Documents"], ["Visa printouts", "Documents"], ["Travel insurance", "Documents"], ["Credit + debit card", "Money"],
      ["Some local cash", "Money"], ["Phone + charger", "Tech"], ["Universal adapter", "Tech"], ["Power bank", "Tech"],
      ["Headphones", "Tech"], ["Toothbrush + paste", "Toiletries"], ["Medication", "Health"], ["Reusable water bottle", "Gear"],
    ]),
  },
  {
    get name() { return tr("packing.templates.clothesWeek"); },
    builtin: true,
    conditions: { min_days: 5 },
    items: items([
      ["T-shirts", "Clothes", 5], ["Trousers", "Clothes", 2], ["Underwear", "Clothes", 7], ["Socks", "Clothes", 7],
      ["Light jacket", "Clothes"], ["Sleepwear", "Clothes"], ["Comfortable walking shoes", "Clothes"], ["Sandals", "Clothes"],
    ]),
  },
  {
    get name() { return tr("packing.templates.beach"); },
    builtin: true,
    conditions: { max_above: 25 },
    items: items([
      ["Swimsuit", "Clothes"], ["Sunscreen SPF 50", "Toiletries"], ["Sunglasses", "Gear"], ["Hat", "Clothes"],
      ["After-sun", "Toiletries"], ["Quick-dry towel", "Gear"], ["Insect repellent", "Health"],
    ]),
  },
  {
    get name() { return tr("packing.templates.cold"); },
    builtin: true,
    conditions: { min_below: 5 },
    items: items([
      ["Down jacket", "Clothes"], ["Thermal base layers", "Clothes"], ["Beanie", "Clothes"], ["Gloves", "Clothes"],
      ["Wool socks", "Clothes"], ["Lip balm", "Toiletries"], ["Hand warmers", "Gear"],
    ]),
  },
  {
    get name() { return tr("packing.templates.toiletries"); },
    builtin: true,
    conditions: {},
    items: items([
      ["Shampoo (travel size)", "Toiletries"], ["Deodorant", "Toiletries"], ["Razor", "Toiletries"], ["Moisturiser", "Toiletries"],
      ["Nail clippers", "Toiletries"], ["First-aid kit", "Health"], ["Hand sanitiser", "Health"],
    ]),
  },
  {
    get name() { return tr("packing.templates.beforeYouGo"); },
    builtin: true,
    conditions: {},
    items: items([
      ["Download offline maps", "Before you go"], ["Install the local taxi app", "Before you go"], ["Download offline translation", "Before you go"],
      ["Set up a VPN", "Before you go"], ["Tell the bank about the trip", "Before you go"], ["Check in online", "Before you go"],
    ]),
  },
];

/** The category picker's list: the built-ins, then custom ones in the order given. */
export function categoryList(custom: string[], used: string[] = []): string[] {
  const all = [...BUILTIN_CATEGORIES, ...custom, ...used];
  const seen = new Set<string>();
  return all.filter((c) => {
    const k = c.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
