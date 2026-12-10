import { describe, expect, it } from "vitest";
import {
  findSame,
  isCardItem,
  isPrepItem,
  itemState,
  limitTone,
  nameOf,
  packingStats,
  parseAllowanceKg,
  parseQuantity,
  prepShare,
  quantityOf,
  sameItem,
  totalGrams,
} from "@/lib/packing";
import { buildSuggestions, missingPlugs, type SuggestionContext } from "@/lib/packing-suggestions";
import { parseConditions, parseTemplateItems, templateMatches, tripTypesOf } from "@/lib/packing-templates";
import type { PackingItem } from "@/lib/types";

const row = (label: string, extra: Partial<PackingItem> = {}): PackingItem => ({
  id: label,
  label,
  category: "General",
  packed: false,
  order_index: 0,
  trip_id: "t",
  user_id: "u",
  created_at: "",
  ...extra,
});

describe("parseQuantity", () => {
  it.each([
    ["Wool socks x5", "Wool socks", 5],
    ["Wool socks X5", "Wool socks", 5],
    ["Socks ×7", "Socks", 7],
    ["Socks×7", "Socks", 7],
    ["Socks 2x", "Socks", 2],
    ["T-shirts (3)", "T-shirts", 3],
    ["2x Chargers", "Chargers", 2],
    ["3 × T-shirts", "T-shirts", 3],
    ["Socks ×0", "Socks", 1],
  ])("%s", (raw, label, quantity) => {
    expect(parseQuantity(raw)).toEqual({ label, quantity });
  });
  it.each(["Box5", "iPhone 15", "Passport", "(2)", "Canon 750D", "Phone box"])("leaves %s alone", (raw) => {
    expect(parseQuantity(raw)).toEqual({ label: raw, quantity: 1 });
  });
  it("reads the quantity from the name only before 023", () => {
    expect(quantityOf(row("Socks ×7"))).toBe(7);
    expect(nameOf(row("Socks ×7"))).toBe("Socks");
    expect(quantityOf(row("Socks ×7", { quantity: 2 }))).toBe(2);
    expect(nameOf(row("Socks ×7", { quantity: 1 }))).toBe("Socks ×7");
  });
});

describe("sorting words", () => {
  it.each(["Download offline maps", "Yandex Go app", "Install VPN", "Google Translate offline", "Yandex Maps"])("%s is a prep task", (l) => expect(isPrepItem(l)).toBe(true));
  it.each(["Passport", "Wool socks", "Sapsan e-ticket", "Hotel bookings printed", "Snacks"])("%s is not", (l) => expect(isPrepItem(l)).toBe(false));
  it.each(["Credit + debit card", "Visa card", "Mastercard", "Debit card", "Cards"])("%s is a card", (l) => expect(isCardItem(l, "Money")).toBe(true));
  it.each([["Visa printouts", "Documents"], ["Visa printouts", "General"], ["SIM card", "Tech"], ["Migration card", "General"], ["Memory card", "Tech"], ["Visa application", "Money"]])("%s (%s) is not", (l, c) => expect(isCardItem(l, c)).toBe(false));
});

describe("sameItem", () => {
  it.each([
    ["Socks", "Wool socks ×5"],
    ["Hat", "Beanie"],
    ["Warm hat", "Beanie"],
    ["Thermal base layers", "Thermals"],
    ["Gloves", "Warm gloves"],
    ["Sunscreen", "Sunscreen SPF 50"],
    ["Power adapter (type G)", "Universal adapter"],
    ["Sapsan 752A e-ticket", "Sapsan e-ticket"],
    ["Cash (USD/EUR)", "Some local cash"],
    ["Laundry kit", "Travel wash"],
  ])("%s ~ %s", (a, b) => expect(sameItem(a, b)).toBe(true));
  it.each([
    ["Passport", "Passport copy"],
    ["Phone", "Phone charger"],
    ["Hat", "Gloves"],
    ["Sunglasses", "Sunscreen"],
  ])("%s ≠ %s", (a, b) => expect(sameItem(a, b)).toBe(false));
  it("finds the first match", () => expect(findSame("hat", ["Socks", "Beanie"])).toBe("Beanie"));
});

describe("states and progress", () => {
  it("packed wins over to buy", () => {
    expect(itemState({ packed: true, to_buy: true })).toBe("packed");
    expect(itemState({ packed: false, to_buy: true })).toBe("to_buy");
    expect(itemState({ packed: false })).toBe("ready");
  });
  it("leaves Before you go out of % packed", () => {
    const items = [
      { packed: true, category: "Clothes" },
      { packed: false, category: "Clothes", to_buy: true },
      { packed: false, category: "Clothes" },
      { packed: true, category: "Before you go" },
      { packed: false, category: "Before you go" },
    ];
    const s = packingStats(items);
    expect(s).toMatchObject({ total: 3, packed: 1, ready: 1, toBuy: 1, beforeYouGo: { total: 2, done: 1 } });
    expect(s.share).toBeCloseTo(1 / 3);
    expect(prepShare(items)).toMatchObject({ done: 2, total: 5 });
    expect(packingStats([]).share).toBe(0);
  });
});

describe("weights", () => {
  it("multiplies by quantity and estimates from presets", () => {
    expect(totalGrams([row("Laptop"), row("Wool socks", { quantity: 5, weight_g: 80 })])).toEqual({ grams: 1500 + 400, estimated: true });
    expect(totalGrams([row("Passport")])).toEqual({ grams: 0, estimated: false });
  });
  it.each([
    ["1 × 23 kg", 23],
    ["2x23kg", 46],
    ["23kg", 23],
    ["Hand luggage only", null],
    [null, null],
  ])("allowance %s", (text, kg) => expect(parseAllowanceKg(text)).toBe(kg));
  it("turns amber above 90% and red above 100%", () => {
    expect(limitTone(18_400, 23)).toBe("ok");
    expect(limitTone(21_000, 23)).toBe("warn");
    expect(limitTone(23_500, 23)).toBe("over");
    expect(limitTone(50_000, null)).toBe("ok");
  });
});

const russia: SuggestionContext = {
  coldest: { temp: -9, place: "Moscow" },
  warmest: { temp: -3, place: "Saint Petersburg" },
  wetShare: 0.5,
  wettest: "Saint Petersburg",
  days: 10,
  entry: [
    { key: "passport", label: "Passport valid for this trip", country: "Russia" },
    { key: null, label: "Migration card", country: "Russia" },
  ],
  bookings: [
    { id: "b1", title: "Sapsan 752A", type: "train" },
    { id: "b2", title: "Hotel Metropol", type: "hotel" },
    { id: "b3", title: "Dinner cruise", type: "tour" },
  ],
  destinations: [{ code: "RU", name: "Russia", plugs: ["C", "F"], cards: "no" }],
  home: { name: "Azerbaijan", plugs: ["C", "F"] },
};

describe("suggestions", () => {
  it("suggests cold-weather items, sock counts and cash, and no adapter for Russia", () => {
    const s = buildSuggestions(russia, []);
    const labels = s.map((x) => x.label);
    expect(labels).toEqual(expect.arrayContaining(["Thermal base layers", "Warm gloves", "Warm hat", "Scarf", "Hand warmers", "Lip balm", "Compact umbrella", "Laundry kit", "Cash (USD/EUR)", "Migration card", "Passport", "Passport copy", "Sapsan 752A e-ticket", "Hotel Metropol confirmation"]));
    expect(labels.some((l) => /adapter/i.test(l))).toBe(false);
    expect(labels).not.toContain("Sun hat");
    expect(s.find((x) => x.label === "Socks")?.quantity).toBe(8);
    expect(s.find((x) => x.label === "Sapsan 752A e-ticket")).toMatchObject({ bookingId: "b1", category: "Documents" });
    expect(labels.some((l) => l.includes("Dinner cruise"))).toBe(false);
  });
  it("skips what is on the list, linked or dismissed", () => {
    const s = buildSuggestions(russia, [{ label: "Wool socks ×5" }, { label: "Beanie" }, { label: "Hotel bookings printed", booking_id: "b2" }], ["cold:scarf"]);
    const labels = s.map((x) => x.label);
    expect(labels).not.toContain("Socks");
    expect(labels).not.toContain("Warm hat");
    expect(labels).not.toContain("Scarf");
    expect(labels).not.toContain("Hotel Metropol confirmation");
    expect(labels).toContain("Underwear");
  });
  it("suggests an adapter only for plug types home lacks", () => {
    expect(missingPlugs(["C", "F"], ["C", "F"])).toEqual([]);
    expect(missingPlugs(["G", "C"], ["C", "F"])).toEqual(["G"]);
    const uk = buildSuggestions({ ...russia, destinations: [{ code: "GB", name: "United Kingdom", plugs: ["G"], cards: "yes" }] }, []);
    expect(uk.find((x) => x.group === "power")?.label).toBe("Power adapter (type G)");
    expect(uk.some((x) => x.group === "money")).toBe(false);
  });
  it("suggests sun things in the heat and nothing for weather it doesn't know", () => {
    const hot = buildSuggestions({ ...russia, coldest: { temp: 22, place: "Baku" }, warmest: { temp: 31, place: "Baku" }, wetShare: 0.1 }, []);
    expect(hot.map((x) => x.label)).toEqual(expect.arrayContaining(["Sunscreen", "Sunglasses", "Sun hat"]));
    const none = buildSuggestions({ ...russia, coldest: null, warmest: null, wetShare: null, days: null }, []);
    expect(none.some((x) => x.group === "climate" || x.group === "length")).toBe(false);
  });
});

describe("templates", () => {
  it("matches when every set condition holds", () => {
    const facts = { minTemp: -9, maxTemp: -3, days: 10, countries: ["RU"], tripTypes: tripTypesOf({ travellers: 1, days: 10, countries: 1 }) };
    expect(templateMatches({ min_below: 5 }, facts)).toBe(true);
    expect(templateMatches({ min_below: 5, countries: ["ru"] }, facts)).toBe(true);
    expect(templateMatches({ min_below: 5, countries: ["GB"] }, facts)).toBe(false);
    expect(templateMatches({ max_above: 25 }, facts)).toBe(false);
    expect(templateMatches({ trip_types: ["solo"] }, facts)).toBe(true);
    expect(templateMatches({}, facts)).toBe(false);
    expect(templateMatches({ min_below: 5 }, { ...facts, minTemp: null })).toBe(false);
  });
  it("reads stored data safely", () => {
    expect(parseConditions({ min_below: "x" })).toEqual({});
    expect(parseTemplateItems([{ label: "Socks", category: "Clothes", quantity: 3 }, { label: "" }, 5])).toEqual([{ label: "Socks", category: "Clothes", quantity: 3 }]);
  });
});

import { packingReminders } from "@/lib/packing-reminders";
import { dontForget, returnItems } from "@/lib/packing-return";
import { buildPackingView, isPackingShare, parsePackingShareConfig } from "@/lib/packing-share";
import type { PackingBag } from "@/lib/types";

describe("packing reminders", () => {
  const items = [row("Coat"), row("Gloves", { packed: true }), row("Gift", { to_buy: true }), row("Download maps", { category: "Before you go" })];
  it("says nothing more than a week out, after leaving, or for an empty list", () => {
    expect(packingReminders({ tripId: "t", left: 8, items })).toEqual([]);
    expect(packingReminders({ tripId: "t", left: -1, items })).toEqual([]);
    expect(packingReminders({ tripId: "t", left: 2, items: [] })).toEqual([]);
  });
  it("asks to start packing from 3 days out, counting only things to pack", () => {
    const r = packingReminders({ tripId: "t", left: 3, items });
    expect(r.map((x) => x.kind)).toEqual(["start", "buy"]);
    expect(r[0]!.title).toBe("Start packing: 2 items left");
    expect(r[1]!.href).toBe("/packing?trip=t&view=shopping");
  });
  it("warns the day before, and only lists things to buy earlier in the week", () => {
    expect(packingReminders({ tripId: "t", left: 1, items }).map((x) => x.kind)).toEqual(["day_before", "buy"]);
    expect(packingReminders({ tripId: "t", left: 6, items }).map((x) => x.kind)).toEqual(["buy"]);
  });
  it("gives each reminder an id per day, so it is sent once", () => {
    expect(packingReminders({ tripId: "t", left: 3, items })[0]!.id).not.toBe(packingReminders({ tripId: "t", left: 2, items })[0]!.id);
  });
});

describe("return trip", () => {
  it("leaves out Before you go, consumables and left-behind items", () => {
    const { keep, left } = returnItems([
      row("Coat"),
      row("Sunscreen"),
      row("Old sneakers", { leave_behind: true }),
      row("Download maps", { category: "Before you go" }),
    ]);
    expect(keep.map((i) => i.label)).toEqual(["Coat"]);
    expect(left.map((i) => i.label)).toEqual(["Sunscreen", "Old sneakers"]);
  });
  it("adds the migration card and hotel safe only when they apply", () => {
    const ids = (x: Parameters<typeof dontForget>[0]) => dontForget(x).map((d) => d.id);
    expect(ids({ items: [], stays: 0, entryLabels: [], shopping: false })).toEqual(["chargers", "passport", "laundry"]);
    expect(ids({ items: [row("Power adapter")], stays: 2, entryLabels: ["Migration card"], shopping: true })).toEqual([
      "chargers",
      "adapters",
      "safe",
      "passport",
      "migration-card",
      "laundry",
      "souvenirs",
    ]);
  });
});

describe("share view", () => {
  const trip = { title: "Russia Winter 2027", start_date: "2027-01-10", end_date: "2027-01-20" };
  const bag = { id: "b1", name: "Checked", order_index: 0 } as PackingBag;
  const items = [
    row("Coat", { category: "Clothes", bag_id: "b1", weight_g: 1200 }),
    row("Gift", { category: "General", to_buy: true }),
    row("Download maps", { category: "Before you go" }),
  ];
  it("only treats packing links as packing shares", () => {
    expect(isPackingShare({ plan: true, packing: true })).toBe(true);
    expect(isPackingShare({ plan: true })).toBe(false);
    expect(parsePackingShareConfig(null)).toEqual({ group: "category", weights: false, list: "all" });
  });
  it("hides weights unless asked", () => {
    const off = buildPackingView({ trip, items, bags: [bag], config: parsePackingShareConfig({}) });
    expect(off.groups.flatMap((g) => g.items).every((i) => i.grams === null)).toBe(true);
    const on = buildPackingView({ trip, items, bags: [bag], config: parsePackingShareConfig({ weights: true }) });
    expect(on.groups.flatMap((g) => g.items).find((i) => i.name === "Coat")!.grams).toBe(1200);
  });
  it("groups by bag and lists only things to buy for the shopping list", () => {
    const byBag = buildPackingView({ trip, items, bags: [bag], config: parsePackingShareConfig({ group: "bag" }) });
    expect(byBag.groups.map((g) => g.heading)).toEqual(["Checked", "Not in a bag"]);
    const shop = buildPackingView({ trip, items, bags: [bag], config: parsePackingShareConfig({ list: "shopping" }) });
    expect(shop.groups.flatMap((g) => g.items).map((i) => i.name)).toEqual(["Gift"]);
  });
});

describe("allowance text", () => {
  it("reads pieces, decimals and plain weights", () => {
    expect(parseAllowanceKg("1 × 23 kg")).toBe(23);
    expect(parseAllowanceKg("2x23kg")).toBe(46);
    expect(parseAllowanceKg("20,5 kg")).toBe(20.5);
    expect(parseAllowanceKg("Hand luggage only")).toBeNull();
    expect(parseAllowanceKg(null)).toBeNull();
  });
});
