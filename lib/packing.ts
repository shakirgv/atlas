import { tr } from "@/lib/i18n";
/**
 * The packing model beyond the bare row: quantities, item states, the "Before you go" section, linked
 * tickets, bags and weights, and safe reads of the columns 023_packing.sql adds (absent until it runs).
 * Pure: server, browser and tests.
 */
import { z } from "zod";
import type { PackingItem } from "@/lib/types";

/** Digital and prep tasks (apps, offline maps, a VPN): done before leaving, never packed. */
export const BEFORE_YOU_GO = "Before you go";
export const GENERAL = "General";

/** Built-in categories, in the order the list shows them. "Before you go" always comes first. */
export const BUILTIN_CATEGORIES = [BEFORE_YOU_GO, "Documents", "Money", "Tech", "Clothes", "Toiletries", "Health", "Gear", GENERAL] as const;

export const isBeforeYouGo = (category: string | null | undefined) => (category ?? "").trim().toLowerCase() === BEFORE_YOU_GO.toLowerCase();

export type ItemState = "to_buy" | "ready" | "packed";
export const ITEM_STATES: readonly ItemState[] = ["to_buy", "ready", "packed"];

/** A packed item is never "to buy": packed wins. */
export function itemState(i: { packed: boolean; to_buy?: boolean | null }): ItemState {
  if (i.packed) return "packed";
  return i.to_buy ? "to_buy" : "ready";
}

/** The row fields for a state. */
export function stateFields(state: ItemState): { packed: boolean; to_buy: boolean } {
  return { packed: state === "packed", to_buy: state === "to_buy" };
}

// ---------------------------------------------------------------------------
// Quantities in names
// ---------------------------------------------------------------------------

const QTY_PATTERNS: { re: RegExp; name: number; qty: number }[] = [
  // "Wool socks x5", "Socks ×7". A letter x needs a space before it, so "Box5" stays a name.
  { re: /^(.*\S)(?:\s+[xX]|\s*×)\s*(\d{1,3})\s*$/, name: 1, qty: 2 },
  // "Socks 2x"
  { re: /^(.*?)\s+(\d{1,3})\s*[xX×]\s*$/, name: 1, qty: 2 },
  // "T-shirts (3)"
  { re: /^(.*\S)\s*\((\d{1,3})\)\s*$/, name: 1, qty: 2 },
  // "2x Chargers", "3 × T-shirts"
  { re: /^(\d{1,3})\s*[xX×]\s+(.+)$/, name: 2, qty: 1 },
];

/** "Wool socks x5" → { label: "Wool socks", quantity: 5 }. The same patterns as migration 023. */
export function parseQuantity(raw: string): { label: string; quantity: number } {
  const text = raw.trim();
  for (const p of QTY_PATTERNS) {
    const m = text.match(p.re);
    if (!m) continue;
    const label = m[p.name]!.trim();
    if (!label) continue;
    return { label, quantity: Math.min(999, Math.max(1, Number(m[p.qty]))) };
  }
  return { label: text, quantity: 1 };
}

/** The quantity of a row. Before 023 runs, it is read from the name. */
export function quantityOf(i: Pick<PackingItem, "label"> & { quantity?: number | null }): number {
  if (typeof i.quantity === "number" && i.quantity >= 1) return i.quantity;
  return parseQuantity(i.label).quantity;
}

/** The name to show: without the quantity when it sits in the name (before 023 runs). */
export function nameOf(i: Pick<PackingItem, "label"> & { quantity?: number | null }): string {
  if (typeof i.quantity === "number") return i.label;
  return parseQuantity(i.label).label;
}

// ---------------------------------------------------------------------------
// Words that sort items
// ---------------------------------------------------------------------------

/** Apps and prep tasks, the same words as migration 023 uses to move them to "Before you go". */
export const PREP_WORDS = /\b(apps?|offline|download|downloads|install|vpn|yandex|maps?|translate|translator)\b/i;
export const isPrepItem = (label: string) => PREP_WORDS.test(label);

const CARD_WORDS = /\b(cards?|credit|debit|visa|mastercard)\b/i;
/** Cards that aren't payment cards, and visa paperwork. */
const NOT_PAYMENT = /\b(sim|e-?sim|memory|sd|micro ?sd|migration|business|boarding|key|gift|loyalty|id|playing|post|greeting|cards? reader|landing)\s*cards?\b|\bvisa\s+(printouts?|application|documents?|copy|copies|letter|invitation|support|photos?|form)\b|\b(e-?visa|visa\s+on\s+arrival)\b/i;

/** "Credit + debit card", "Visa card": items the card warning is about. Documents (visa printouts) never are. */
export function isCardItem(label: string, category?: string | null) {
  if ((category ?? "").toLowerCase() === "documents") return false;
  return CARD_WORDS.test(label) && !NOT_PAYMENT.test(label);
}

/** Used up on the trip: left out of return packing. */
const CONSUMABLE = /\b(sunscreen|sun ?cream|spf|after-?sun|shampoo|conditioner|toothpaste|snacks?|hand ?warmers?|tissues|wipes|lotion|soap|shower gel|insect repellent|repellent|batteries|plasters|painkillers|pills|vitamins|tea bags|instant noodles)\b/i;
export const isConsumable = (label: string) => CONSUMABLE.test(label);

// ---------------------------------------------------------------------------
// Fuzzy names: "never suggest what's already on the list"
// ---------------------------------------------------------------------------

/** Words that mean the same thing on a packing list, folded to one. */
const SYNONYMS: [RegExp, string][] = [
  [/\b(beanie|woolly hat|winter hat|toque)\b/g, "hat"],
  [/\b(mittens?)\b/g, "gloves"],
  [/\b(thermals?|thermal underwear|base ?layers?|long johns)\b/g, "thermal"],
  [/\b(raincoat|rain jacket|waterproof jacket|poncho)\b/g, "rainjacket"],
  [/\b(sun ?cream|sunblock|spf)\b/g, "sunscreen"],
  [/\b(shades|sun ?glasses)\b/g, "sunglasses"],
  [/\b(adaptor|adapters|adaptors|plug converter|travel plug)\b/g, "adapter"],
  [/\b(boxers|briefs|knickers|undies)\b/g, "underwear"],
  [/\b(chapstick|lip ?balm|lip salve)\b/g, "lipbalm"],
  [/\b(hand ?warmers?|heat packs?)\b/g, "handwarmer"],
  [/\b(e-?tickets?|tickets?|boarding pass(es)?)\b/g, "ticket"],
  [/\b(laundry (kit|bag|detergent|soap)|travel wash|detergent)\b/g, "laundry"],
];

const STOP = new Set(["a", "an", "the", "of", "for", "and", "pair", "pairs", "set", "some", "my", "extra", "spare", "travel", "small", "warm", "universal", "power", "compact", "+", "&"]);

/** Lower case, no quantity, brackets or punctuation, synonyms folded, simple plurals made singular. */
export function normalizeName(label: string): string[] {
  let s = parseQuantity(label).label.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\([^)]*\)/g, " ");
  for (const [re, to] of SYNONYMS) s = s.replace(re, to);
  return s
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .filter((w, i, all) => w !== all[i - 1]);
}

/**
 * True when two names are the same item: one's words all inside the other's with the same last word
 * ("Socks" and "Wool socks", but not "Passport" and "Passport copy"), or mostly the same words.
 */
export function sameItem(a: string, b: string): boolean {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x.length || !y.length) return false;
  const xs = new Set(x);
  const ys = new Set(y);
  const shared = [...xs].filter((w) => ys.has(w)).length;
  if ((shared === xs.size || shared === ys.size) && x.at(-1) === y.at(-1)) return true;
  return shared / new Set([...xs, ...ys]).size >= 0.6;
}

/** The first name on the list that is the same item, or null. */
export function findSame(label: string, names: string[]): string | null {
  return names.find((n) => sameItem(label, n)) ?? null;
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

type StatItem = { packed: boolean; category?: string | null; to_buy?: boolean | null };

export type PackingStats = {
  /** Things to pack: everything except "Before you go". */
  total: number;
  packed: number;
  ready: number;
  toBuy: number;
  /** packed / total, 0 to 1. An empty list is 0. */
  share: number;
  beforeYouGo: { total: number; done: number };
};

export function packingStats(items: StatItem[]): PackingStats {
  let total = 0;
  let packed = 0;
  let toBuy = 0;
  let bygTotal = 0;
  let bygDone = 0;
  for (const i of items) {
    if (isBeforeYouGo(i.category)) {
      bygTotal++;
      if (i.packed) bygDone++;
      continue;
    }
    total++;
    const s = itemState(i);
    if (s === "packed") packed++;
    else if (s === "to_buy") toBuy++;
  }
  return { total, packed, ready: total - packed - toBuy, toBuy, share: total ? packed / total : 0, beforeYouGo: { total: bygTotal, done: bygDone } };
}

/** Packed plus "Before you go" done, over both: what trip prep progress counts. */
export function prepShare(items: StatItem[]) {
  const s = packingStats(items);
  const all = s.total + s.beforeYouGo.total;
  return { done: s.packed + s.beforeYouGo.done, total: all, share: all ? (s.packed + s.beforeYouGo.done) / all : 0 };
}

// ---------------------------------------------------------------------------
// Bags and weights
// ---------------------------------------------------------------------------

export type BagKind = "carry_on" | "checked" | "wearing" | "other";
export const BAG_KINDS: readonly BagKind[] = ["carry_on", "checked", "wearing", "other"];
export const DEFAULT_BAGS: { name: string; kind: BagKind }[] = [
  { get name() { return tr("packing.bags.carryOn"); }, kind: "carry_on" },
  { get name() { return tr("packing.bags.checked"); }, kind: "checked" },
  { get name() { return tr("packing.bags.wearing"); }, kind: "wearing" },
];

/** Grams for one piece of common items. A preset is offered when editing and estimates an item with no weight. */
export const WEIGHT_PRESETS: { match: RegExp; label: string; grams: number }[] = [
  { match: /\b(down jacket|parka|winter (coat|jacket)|coat|jacket)\b/i, get label() { return tr("packing.weights.jacket"); }, grams: 1200 },
  { match: /\b(boots?)\b/i, get label() { return tr("packing.weights.boots"); }, grams: 1400 },
  { match: /\b(sweaters?|jumpers?|hoodies?|fleece|cardigans?)\b/i, get label() { return tr("packing.weights.sweater"); }, grams: 500 },
  { match: /\b(jeans)\b/i, get label() { return tr("packing.weights.jeans"); }, grams: 600 },
  { match: /\b(laptops?|macbook|notebook computer)\b/i, get label() { return tr("packing.weights.laptop"); }, grams: 1500 },
  { match: /\b(phones?|iphone|smartphone)\b/i, get label() { return tr("packing.weights.phone"); }, grams: 200 },
  { match: /\b(shoes|sneakers|trainers)\b/i, get label() { return tr("packing.weights.shoes"); }, grams: 900 },
  { match: /\b(trousers|pants|chinos)\b/i, get label() { return tr("packing.items.trousers"); }, grams: 500 },
  { match: /\b(t-?shirts?|tees?)\b/i, get label() { return tr("packing.weights.tshirt"); }, grams: 150 },
  { match: /\b(thermal|base ?layers?|long johns)\b/i, get label() { return tr("packing.weights.thermal"); }, grams: 250 },
  { match: /\b(socks?)\b/i, get label() { return tr("packing.items.socks"); }, grams: 60 },
  { match: /\b(underwear|boxers|briefs)\b/i, get label() { return tr("packing.items.underwear"); }, grams: 60 },
  { match: /\b(cameras?)\b/i, get label() { return tr("packing.weights.camera"); }, grams: 700 },
  { match: /\b(power ?banks?)\b/i, get label() { return tr("packing.items.powerBank"); }, grams: 300 },
  { match: /\b(tablets?|ipad|kindle|e-?reader)\b/i, get label() { return tr("packing.weights.tablet"); }, grams: 450 },
  { match: /\b(books?)\b/i, get label() { return tr("packing.weights.book"); }, grams: 350 },
  { match: /\b(towels?)\b/i, get label() { return tr("packing.weights.towel"); }, grams: 400 },
  { match: /\b(toiletr(y|ies)|wash ?bag)\b/i, get label() { return tr("packing.weights.toiletryBag"); }, grams: 800 },
];

/** The buttons in the weight field: the six the task names, in that order. */
export const QUICK_WEIGHTS = WEIGHT_PRESETS.filter((p) => ["Jacket", "Boots", "Sweater", "Jeans", "Laptop", "Phone"].includes(p.label));

export function presetGrams(label: string): number | null {
  return WEIGHT_PRESETS.find((p) => p.match.test(label))?.grams ?? null;
}

/** Grams of one piece: its own weight, else a preset estimate. */
export function unitGrams(i: Pick<PackingItem, "label"> & { weight_g?: number | null }): { grams: number | null; estimated: boolean } {
  if (typeof i.weight_g === "number") return { grams: i.weight_g, estimated: false };
  const p = presetGrams(i.label);
  return { grams: p, estimated: p !== null };
}

/** Total grams of the items, quantity included. Items with no weight and no preset count as 0. */
export function totalGrams(items: (Pick<PackingItem, "label"> & { weight_g?: number | null; quantity?: number | null })[]) {
  let grams = 0;
  let estimated = false;
  for (const i of items) {
    const u = unitGrams(i);
    if (u.grams === null) continue;
    grams += u.grams * quantityOf(i);
    estimated ||= u.estimated;
  }
  return { grams, estimated };
}

export const kg = (grams: number) => Math.round(grams / 100) / 10;

/** "1 × 23 kg" → 23, "2x23kg" → 46, "23kg" → 23, "Hand luggage only" → null. */
export function parseAllowanceKg(text: string | null | undefined): number | null {
  const t = (text ?? "").toLowerCase();
  const pieces = t.match(/(\d{1,2})\s*[x×*]\s*(\d{1,2}(?:[.,]\d)?)\s*kg/);
  if (pieces) return Number(pieces[1]) * Number(pieces[2]!.replace(",", "."));
  const one = t.match(/(\d{1,3}(?:[.,]\d)?)\s*kg/);
  return one ? Number(one[1]!.replace(",", ".")) : null;
}

export type LimitTone = "ok" | "warn" | "over";
/** Amber above 90% of the allowance, red above 100%. */
export function limitTone(grams: number, limitKg: number | null): LimitTone {
  if (!limitKg) return "ok";
  const ratio = grams / (limitKg * 1000);
  return ratio > 1 ? "over" : ratio > 0.9 ? "warn" : "ok";
}

// ---------------------------------------------------------------------------
// Safe reads of the 023 columns
// ---------------------------------------------------------------------------

export type ItemExtras = {
  quantity: number;
  name: string;
  note: string | null;
  toBuy: boolean;
  bagId: string | null;
  weightG: number | null;
  bookingId: string | null;
  documentId: string | null;
  leaveBehind: boolean;
  returnPacked: boolean;
};

export function extrasOf(i: PackingItem): ItemExtras {
  return {
    quantity: quantityOf(i),
    name: nameOf(i),
    note: i.note ?? null,
    toBuy: Boolean(i.to_buy),
    bagId: i.bag_id ?? null,
    weightG: typeof i.weight_g === "number" ? i.weight_g : null,
    bookingId: i.booking_id ?? null,
    documentId: i.document_id ?? null,
    leaveBehind: Boolean(i.leave_behind),
    returnPacked: Boolean(i.return_packed),
  };
}

/** True once 023 has run: the rows carry its columns. An empty list can't tell, so the caller asks the table. */
export const hasItemColumns = (rows: PackingItem[]) => rows.some((r) => "quantity" in r);

// ---------------------------------------------------------------------------
// Per-trip preferences (trips.packing_prefs)
// ---------------------------------------------------------------------------

/** Icons a custom category can have. Names of lucide icons, mapped to components in the browser. */
export const CATEGORY_ICONS = ["package", "shirt", "plug", "file", "wallet", "heart", "backpack", "droplets", "camera", "baby", "dog", "dumbbell", "tent", "gift", "briefcase", "book", "music", "snowflake", "sun", "utensils", "bike", "pill", "glasses", "gamepad"] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

export const packingPrefsSchema = z.object({
  /** Categories I made, with their icons. */
  categories: z.array(z.object({ name: z.string().trim().min(1).max(40), icon: z.enum(CATEGORY_ICONS) })).max(40).default([]),
  /** Category names in the order I dragged them to. Names not here follow in the usual order. */
  order: z.array(z.string().max(40)).max(80).default([]),
  /** Suggestions I dismissed ("rule:item"). */
  dismissed: z.array(z.string().max(160)).max(500).default([]),
});
export type PackingPrefs = z.output<typeof packingPrefsSchema>;

export function parsePrefs(json: unknown): PackingPrefs {
  const r = packingPrefsSchema.safeParse(json ?? {});
  return r.success ? r.data : { categories: [], order: [], dismissed: [] };
}

/** The categories in list order: my drag order first, then built-ins, custom ones and any found on items. */
export function orderCategories(prefs: PackingPrefs, used: string[]): string[] {
  const all = [...BUILTIN_CATEGORIES, ...prefs.categories.map((c) => c.name), ...used];
  const seen = new Set<string>();
  const unique = all.filter((c) => {
    const k = c.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const rank = new Map(prefs.order.map((n, i) => [n.toLowerCase(), i]));
  return unique
    .map((c, i) => ({ c, i, r: rank.get(c.toLowerCase()) }))
    .sort((a, b) => (a.r ?? 1000 + a.i) - (b.r ?? 1000 + b.i))
    .map((x) => x.c);
}
