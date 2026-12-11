import { tr } from "@/lib/i18n";
/**
 * "Suggested for this trip": every rule in one place. A rule has a condition on the trip and the items
 * it suggests, each with a short reason. To add one, add an entry to SUGGESTION_RULES.
 * Pure: server, browser and tests.
 */
import { findSame } from "@/lib/packing";
import { fmtTemp } from "@/lib/format";

export type SuggestionGroup = "climate" | "length" | "documents" | "bookings" | "power" | "money";
export const SUGGESTION_GROUPS: readonly SuggestionGroup[] = ["climate", "length", "documents", "bookings", "power", "money"];
export const SUGGESTION_GROUP_LABEL: Record<SuggestionGroup, string> = {
  get climate() { return tr("packing.suggestions.groups.climate"); },
  get length() { return tr("packing.suggestions.groups.length"); },
  get documents() { return tr("packing.suggestions.groups.documents"); },
  get bookings() { return tr("packing.suggestions.groups.bookings"); },
  get power() { return tr("packing.suggestions.groups.power"); },
  get money() { return tr("packing.suggestions.groups.money"); },
};

export type Destination = {
  code: string;
  name: string;
  /** IEC letters, e.g. ["C", "F"]. Empty when unknown. */
  plugs: string[];
  /** Whether cards from home work there. */
  cards: "yes" | "limited" | "no" | null;
};

export type SuggestionContext = {
  /** Coldest typical (or forecast) low of the trip's cities, °C, and where. Null while loading or unknown. */
  coldest: { temp: number; place: string } | null;
  warmest: { temp: number; place: string } | null;
  /** Share of the trip's days with rain or snow, 0 to 1. */
  wetShare: number | null;
  wettest: string | null;
  /** Days, first to last inclusive. */
  days: number | null;
  /** Items on the trip's entry checklists. `key` is the starter key ("passport", "ticket") when it is one. */
  entry: { key: string | null; label: string; country: string }[];
  bookings: { id: string; title: string; type: string }[];
  destinations: Destination[];
  home: { name: string; plugs: string[] };
};

export type SuggestionItem = { key: string; label: string; category: string; quantity?: number; bookingId?: string };

export type SuggestionRule = {
  id: string;
  group: SuggestionGroup;
  when: (c: SuggestionContext) => boolean;
  reason: (c: SuggestionContext) => string;
  items: (c: SuggestionContext) => SuggestionItem[];
};

export type Suggestion = {
  /** Stable across visits: "rule:item". Used to remember a dismissal. */
  id: string;
  group: SuggestionGroup;
  reason: string;
  label: string;
  category: string;
  quantity: number;
  bookingId: string | null;
};

const deg = (t: number) => fmtTemp(t).replace(/^-/, "−");
const transport = new Set(["flight", "train", "bus", "ferry"]);
const stays = new Set(["hotel", "hostel", "apartment"]);
/** Labels for entry checklist starters, as things to carry. A custom checklist item keeps its own words. */
const ENTRY_ITEMS: Record<string, string> = {
  get passport() { return tr("packing.suggestions.entryItems.passport"); },
  get photo() { return tr("packing.suggestions.entryItems.photo"); },
  get accommodation() { return tr("packing.suggestions.entryItems.accommodation"); },
  get ticket() { return tr("packing.suggestions.entryItems.ticket"); },
  get funds() { return tr("packing.suggestions.entryItems.funds"); },
  get insurance() { return tr("packing.suggestions.entryItems.insurance"); },
  get vaccination() { return tr("packing.suggestions.entryItems.vaccination"); },
};

const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : tr("settings.cleanup.pair", { a: xs.slice(0, -1).join(", "), b: xs.at(-1) ?? "" }));

/** Plug types at the destination that home doesn't have. */
export function missingPlugs(dest: string[], home: string[]) {
  const have = new Set(home.map((p) => p.toUpperCase()));
  return Array.from(new Set(dest.map((p) => p.toUpperCase()))).filter((p) => !have.has(p)).sort();
}

export const SUGGESTION_RULES: SuggestionRule[] = [
  {
    id: "cold",
    group: "climate",
    when: (c) => c.coldest !== null && c.coldest.temp <= 0,
    reason: (c) => tr("packing.suggestions.reasons.cold", { temp: deg(c.coldest!.temp), place: c.coldest!.place }),
    items: () => [
      { key: "thermal", label: tr("packing.items.thermals"), category: "Clothes" },
      { key: "gloves", label: tr("packing.suggestions.items.gloves"), category: "Clothes" },
      { key: "hat", label: tr("packing.suggestions.items.hat"), category: "Clothes" },
      { key: "scarf", label: tr("packing.suggestions.items.scarf"), category: "Clothes" },
      { key: "handwarmers", label: tr("packing.items.handWarmers"), category: "Gear" },
      { key: "lipbalm", label: tr("packing.items.lipBalm"), category: "Toiletries" },
    ],
  },
  {
    id: "hot",
    group: "climate",
    when: (c) => c.warmest !== null && c.warmest.temp >= 25,
    reason: (c) => tr("packing.suggestions.reasons.hot", { temp: deg(c.warmest!.temp), place: c.warmest!.place }),
    items: () => [
      { key: "sunscreen", label: tr("packing.suggestions.items.sunscreen"), category: "Toiletries" },
      { key: "sunglasses", label: tr("packing.items.sunglasses"), category: "Gear" },
      { key: "hat", label: tr("packing.suggestions.items.sunHat"), category: "Clothes" },
    ],
  },
  {
    id: "rain",
    group: "climate",
    when: (c) => c.wetShare !== null && c.wetShare > 0.3,
    reason: (c) => (c.wettest ? tr("packing.suggestions.reasons.rainIn", { percent: Math.round(c.wetShare! * 100), place: c.wettest }) : tr("packing.suggestions.reasons.rain", { percent: Math.round(c.wetShare! * 100) })),
    items: () => [
      { key: "umbrella", label: tr("packing.suggestions.items.umbrella"), category: "Gear" },
      { key: "rainjacket", label: tr("packing.suggestions.items.rainJacket"), category: "Clothes" },
    ],
  },
  {
    id: "length",
    group: "length",
    when: (c) => c.days !== null && c.days > 0,
    reason: (c) => `${c.days} day${c.days === 1 ? "" : "s"}: one a day up to a week, plus a spare`,
    items: (c) => [
      { key: "socks", label: tr("packing.items.socks"), category: "Clothes", quantity: Math.min(c.days!, 7) + 1 },
      { key: "underwear", label: tr("packing.items.underwear"), category: "Clothes", quantity: Math.min(c.days!, 7) + 1 },
    ],
  },
  {
    id: "laundry",
    group: "length",
    when: (c) => c.days !== null && c.days >= 8,
    reason: (c) => tr("packing.suggestions.reasons.laundry", { days: c.days ?? 0 }),
    items: () => [{ key: "laundry", label: tr("packing.suggestions.items.laundry"), category: "Toiletries" }],
  },
  {
    id: "entry",
    group: "documents",
    when: (c) => c.entry.length > 0,
    reason: (c) => tr("packing.suggestions.reasons.entry", { countries: listJoin(Array.from(new Set(c.entry.map((e) => e.country)))) }),
    items: (c) => [
      ...c.entry.map((e) => ({ key: e.key ?? e.label.toLowerCase(), label: (e.key && ENTRY_ITEMS[e.key]) || e.label, category: "Documents" })),
      { key: "passport-copy", label: tr("packing.suggestions.items.passportCopy"), category: "Documents" },
    ],
  },
  {
    id: "tickets",
    group: "bookings",
    when: (c) => c.bookings.some((b) => transport.has(b.type) || stays.has(b.type)),
    reason: () => tr("packing.suggestions.reasons.tickets"),
    items: (c) =>
      c.bookings
        .filter((b) => transport.has(b.type) || stays.has(b.type))
        .map((b) => ({ key: b.id, label: transport.has(b.type) ? tr("packing.suggestions.items.eTicket", { title: b.title }) : tr("packing.suggestions.items.confirmation", { title: b.title }), category: "Documents", bookingId: b.id })),
  },
  {
    id: "adapter",
    group: "power",
    when: (c) => c.home.plugs.length > 0 && c.destinations.some((d) => missingPlugs(d.plugs, c.home.plugs).length > 0),
    reason: (c) => {
      const need = c.destinations.filter((d) => missingPlugs(d.plugs, c.home.plugs).length);
      return `${listJoin(need.map((d) => d.name))} use${need.length === 1 ? "s" : ""} ${listJoin(Array.from(new Set(need.flatMap((d) => missingPlugs(d.plugs, c.home.plugs)))).sort().map((p) => `type ${p}`))}; ${c.home.name} uses ${c.home.plugs.join(", ")}`;
    },
    items: (c) => {
      const types = Array.from(new Set(c.destinations.flatMap((d) => missingPlugs(d.plugs, c.home.plugs)))).sort();
      return [{ key: types.join(""), label: tr("packing.suggestions.items.adapter", { types: types.join("/") }), category: "Tech" }];
    },
  },
  {
    id: "cash",
    group: "money",
    when: (c) => c.destinations.some((d) => d.cards === "no" || d.cards === "limited"),
    reason: (c) => {
      const d = c.destinations.filter((x) => x.cards === "no" || x.cards === "limited");
      return tr(d.some((x) => x.cards === "no") ? "packing.suggestions.reasons.cashNo" : "packing.suggestions.reasons.cash", { countries: listJoin(d.map((x) => x.name)) });
    },
    items: () => [{ key: "usd-eur", label: tr("packing.suggestions.items.cash"), category: "Money" }],
  },
];

/**
 * The suggestions for a trip: rules that hold, minus what's dismissed and what's already on the list
 * (a fuzzy name match, or an item already linked to the booking). The first rule to suggest a name wins.
 */
export function buildSuggestions(
  c: SuggestionContext,
  list: { label: string; booking_id?: string | null }[],
  dismissed: Iterable<string> = [],
  rules: SuggestionRule[] = SUGGESTION_RULES,
): Suggestion[] {
  const hidden = new Set(dismissed);
  const names = list.map((i) => i.label);
  const linked = new Set(list.map((i) => i.booking_id).filter(Boolean));
  const out: Suggestion[] = [];
  for (const rule of rules) {
    if (!rule.when(c)) continue;
    const reason = rule.reason(c);
    for (const it of rule.items(c)) {
      const id = `${rule.id}:${it.key}`;
      if (hidden.has(id)) continue;
      if (it.bookingId && linked.has(it.bookingId)) continue;
      if (findSame(it.label, names) || findSame(it.label, out.map((s) => s.label))) continue;
      out.push({ id, group: rule.group, reason, label: it.label, category: it.category, quantity: it.quantity ?? 1, bookingId: it.bookingId ?? null });
    }
  }
  return out;
}
