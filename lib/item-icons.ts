import { tr } from "@/lib/i18n";
import {
  Bus,
  Coffee,
  Martini,
  Sparkles,
  CarFront,
  Circle,
  DoorOpen,
  Footprints,
  Hotel,
  Landmark,
  Library,
  type LucideIcon,
  Mountain,
  MoonStar,
  Plane,
  Sailboat,
  ShoppingBag,
  Sun,
  TrainFront,
  UtensilsCrossed,
} from "lucide-react";

/** The kinds an itinerary item is shown as. Stored items only carry a coarse type, so the kind is derived. */
export const ITEM_KINDS = ["flight", "train", "bus", "ferry", "car", "walk", "checkin", "checkout", "sight", "museum", "food", "cafe", "nightlife", "activity", "shopping", "nature", "free", "wellbeing", "other"] as const;
/** Kinds that are only derived from the title, never picked by hand (the database's check on `kind` doesn't list them). */
export const DERIVED_ONLY_KINDS: readonly ItemKind[] = ["wellbeing"];
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_KIND_META: Record<ItemKind, { label: string; icon: LucideIcon; color: string }> = {
  flight: { get label() { return tr("enums.bookingType.flight"); }, icon: Plane, color: "#4B7BA8" },
  train: { get label() { return tr("enums.bookingType.train"); }, icon: TrainFront, color: "#4B7BA8" },
  bus: { get label() { return tr("enums.bookingType.bus"); }, icon: Bus, color: "#4B7BA8" },
  ferry: { get label() { return tr("enums.bookingType.ferry"); }, icon: Sailboat, color: "#4B7BA8" },
  car: { get label() { return tr("enums.bookingType.car"); }, icon: CarFront, color: "#4B7BA8" },
  walk: { get label() { return tr("enums.transport.walk"); }, icon: Footprints, color: "var(--accent)" },
  checkin: { get label() { return tr("itinerary.itemKinds.checkin"); }, icon: Hotel, color: "#5A6B8C" },
  checkout: { get label() { return tr("itinerary.itemKinds.checkout"); }, icon: DoorOpen, color: "#5A6B8C" },
  sight: { get label() { return tr("enums.placeCategory.sight"); }, icon: Landmark, color: "#E8532F" },
  museum: { get label() { return tr("enums.placeCategory.museum"); }, icon: Library, color: "#7C8DB5" },
  food: { get label() { return tr("enums.placeCategory.food"); }, icon: UtensilsCrossed, color: "#D9822B" },
  cafe: { get label() { return tr("enums.placeCategory.cafe"); }, icon: Coffee, color: "#8A6E4B" },
  nightlife: { get label() { return tr("enums.placeCategory.nightlife"); }, icon: Martini, color: "#9B5DE5" },
  activity: { get label() { return tr("enums.placeCategory.activity"); }, icon: Sparkles, color: "#F2A93B" },
  shopping: { get label() { return tr("enums.placeCategory.shopping"); }, icon: ShoppingBag, color: "#C46A9A" },
  nature: { get label() { return tr("enums.placeCategory.nature"); }, icon: Mountain, color: "#0E7C7B" },
  free: { get label() { return tr("enums.stopType.free"); }, icon: Sun, color: "var(--visited)" },
  wellbeing: { get label() { return tr("itinerary.itemKinds.wellbeing"); }, icon: MoonStar, color: "#6B5CA5" },
  other: { get label() { return tr("common.other"); }, icon: Circle, color: "#9AA0A8" },
};

const TITLE_RULES: [RegExp, ItemKind][] = [
  [/^jet lag/i, "wellbeing"],
  [/\b(flight|fly|flying|plane|airport|boarding)\b|✈/i, "flight"],
  [/\b(train|rail|metro|subway|sapsan|lastochka)\b/i, "train"],
  [/\b(bus|coach|marshrutka)\b/i, "bus"],
  [/\b(ferry|boat|cruise)\b/i, "ferry"],
  [/\b(car|drive|driving|taxi|uber|yandex go|transfer)\b/i, "car"],
  [/\bcheck[\s-]?out\b/i, "checkout"],
  [/\bcheck[\s-]?in\b/i, "checkin"],
  [/\b(museum|gallery|hermitage)\b/i, "museum"],
  [/\b(walk|walking|hike|stroll)\b/i, "walk"],
  [/\b(lunch|dinner|breakfast|brunch|cafe|café|restaurant|food)\b/i, "food"],
  [/\b(shop|shopping|market|mall)\b/i, "shopping"],
  [/\b(park|lake|mountain|beach|garden|nature)\b/i, "nature"],
];

/** A place's category as the kind of the stop that visits it. A bed is a check-in, a station a train. */
export const PLACE_KIND: Record<string, ItemKind> = { sight: "sight", museum: "museum", food: "food", cafe: "cafe", nightlife: "nightlife", nature: "nature", shopping: "shopping", stay: "checkin", transport: "train", activity: "activity", other: "other" };

const TRANSPORT_KINDS = new Set<ItemKind>(["flight", "train", "bus", "ferry", "car", "walk"]);

export const isItemKind = (v: unknown): v is ItemKind => typeof v === "string" && (ITEM_KINDS as readonly string[]).includes(v);

type KindInput = { type: string; title?: string | null; kind?: string | null };

/**
 * The kind a stop has before any hand-picked one: the linked place's category first (GUM is shopping, the
 * Bolshoi is nightlife), then the title and the stored coarse type. "08:05 Flight Baku → Moscow" shows a plane.
 */
export function derivedKind(item: Omit<KindInput, "kind">, placeCategory?: string | null): ItemKind {
  const title = item.title ?? "";
  const fromTitle = TITLE_RULES.find(([re]) => re.test(title))?.[1];
  if (placeCategory && PLACE_KIND[placeCategory]) {
    const fromPlace = PLACE_KIND[placeCategory]!;
    // A hotel or a station says only roughly what happens there; the title says check-out or flight.
    if (fromPlace === "checkin") return fromTitle === "checkout" ? "checkout" : "checkin";
    if (fromPlace === "train") return fromTitle && TRANSPORT_KINDS.has(fromTitle) ? fromTitle : "train";
    return fromPlace;
  }
  switch (item.type) {
    case "transport":
      return fromTitle && TRANSPORT_KINDS.has(fromTitle) ? fromTitle : "train";
    case "stay":
      return fromTitle === "checkout" ? "checkout" : "checkin";
    case "food":
      return fromTitle === "nightlife" ? "nightlife" : "food";
    case "free":
      return "free";
    default:
      if (fromTitle) return fromTitle;
      return item.type === "activity" ? "sight" : "other";
  }
}

/** The kind a stop is shown as: the one picked by hand, else the one its place and title give. */
export function itemKind(item: KindInput, placeCategory?: string | null): ItemKind {
  return isItemKind(item.kind) ? item.kind : derivedKind(item, placeCategory);
}

/** A hand-picked kind that differs from what the place would give, marked "custom" in the planner. */
export const isCustomKind = (item: KindInput, placeCategory?: string | null) => isItemKind(item.kind) && item.kind !== derivedKind(item, placeCategory);

/** The coarse type stored with a stop of this kind (the column only holds five). */
export function typeForKind(kind: ItemKind): "activity" | "food" | "transport" | "stay" | "free" {
  if (TRANSPORT_KINDS.has(kind) && kind !== "walk") return "transport";
  if (kind === "checkin" || kind === "checkout") return "stay";
  if (kind === "food" || kind === "cafe") return "food";
  if (kind === "free") return "free";
  return "activity";
}

/** A booking's kind: its transport mode, a check-in or check-out for a stay, an activity for a tour. */
export function bookingKind(type: string, part: "start" | "end" = "start"): ItemKind {
  if (type === "hotel" || type === "hostel" || type === "apartment") return part === "end" ? "checkout" : "checkin";
  if (type === "tour") return "activity";
  if (TRANSPORT_KINDS.has(type as ItemKind)) return type as ItemKind;
  return "other";
}

export function itemIconMeta(item: KindInput, placeCategory?: string | null) {
  return ITEM_KIND_META[itemKind(item, placeCategory)];
}
