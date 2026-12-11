import { tr } from "@/lib/i18n";
/**
 * The public, read-only packing list at /share/[token]. It is a plan link (config.plan) of kind "trip" with
 * config.packing set, so it opens only under /share/ and never as the trip's plan or story.
 * The view is built field by field: bookings, documents and weights (unless asked for) have no field here.
 * Pure: server, browser and tests.
 */
import { z } from "zod";
import { fmtRange } from "@/lib/dates";
import { extrasOf, isBeforeYouGo, itemState, kg, orderCategories, packingStats, parsePrefs, totalGrams, type ItemState } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";

export const packingShareConfigSchema = z.object({
  group: z.enum(["category", "bag"]).default("category"),
  weights: z.boolean().default(false),
  /** The whole list, or only what's still to buy. */
  list: z.enum(["all", "shopping"]).default("all"),
});
export type PackingShareConfig = z.output<typeof packingShareConfigSchema>;

export const isPackingShare = (config: unknown) => typeof config === "object" && config !== null && (config as { packing?: unknown }).packing === true;

/** Bad stored config falls back to the most private settings. */
export function parsePackingShareConfig(json: unknown): PackingShareConfig {
  const r = packingShareConfigSchema.safeParse(json ?? {});
  return r.success ? r.data : { group: "category", weights: false, list: "all" };
}

export type PublicPackingItem = { name: string; quantity: number; note: string | null; state: ItemState; grams: number | null };
export type PublicPackingGroup = { heading: string; items: PublicPackingItem[] };
export type PublicPackingView = {
  title: string;
  /** "Shopping list" when only what's to buy is shared. */
  subtitle: string;
  dateLine: string | null;
  groups: PublicPackingGroup[];
  packed: number;
  total: number;
  weights: boolean;
};

type Bag = { id: string; name: string; order_index: number };

export function buildPackingView(input: {
  trip: { title: string; start_date: string | null; end_date: string | null; packing_prefs?: unknown };
  items: PackingItem[];
  bags: Bag[];
  config: PackingShareConfig;
}): PublicPackingView {
  const { trip, bags, config } = input;
  const items = config.list === "shopping" ? input.items.filter((i) => itemState(i) === "to_buy") : input.items;
  const toPublic = (i: PackingItem): PublicPackingItem => {
    const x = extrasOf(i);
    const g = config.weights ? totalGrams([{ label: x.name, weight_g: x.weightG, quantity: x.quantity }]) : null;
    return { name: x.name, quantity: x.quantity, note: x.note, state: itemState(i), grams: g && g.grams ? g.grams : null };
  };
  let groups: PublicPackingGroup[];
  if (config.group === "bag" && bags.length) {
    const sorted = [...bags].sort((a, b) => a.order_index - b.order_index);
    groups = [
      ...sorted.map((b) => ({ heading: b.name, items: items.filter((i) => i.bag_id === b.id && !isBeforeYouGo(i.category)).map(toPublic) })),
      { heading: tr("packing.list.notInBag"), items: items.filter((i) => !isBeforeYouGo(i.category) && !sorted.some((b) => b.id === i.bag_id)).map(toPublic) },
    ];
  } else {
    const cats = orderCategories(parsePrefs(trip.packing_prefs), items.map((i) => i.category));
    groups = cats.map((c) => ({ heading: c, items: items.filter((i) => i.category === c).map(toPublic) }));
  }
  const s = packingStats(items);
  return {
    title: trip.title,
    subtitle: config.list === "shopping" ? tr("packing.views.shopping") : tr("settings.shareLinks.types.packing"),
    dateLine: trip.start_date || trip.end_date ? fmtRange(trip.start_date, trip.end_date) : null,
    groups: groups.filter((g) => g.items.length),
    packed: s.packed,
    total: s.total,
    weights: config.weights,
  };
}

export const kgText = (grams: number) => tr("packing.bags.weight", { kg: kg(grams) });
