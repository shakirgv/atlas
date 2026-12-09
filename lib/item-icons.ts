import {
  Bus,
  CarFront,
  Circle,
  DoorOpen,
  Footprints,
  Hotel,
  Landmark,
  Library,
  type LucideIcon,
  Mountain,
  Plane,
  Sailboat,
  ShoppingBag,
  Sun,
  TrainFront,
  UtensilsCrossed,
} from "lucide-react";

/** The kinds an itinerary item is shown as. Stored items only carry a coarse type, so the kind is derived. */
export const ITEM_KINDS = ["flight", "train", "bus", "ferry", "car", "walk", "checkin", "checkout", "sight", "museum", "food", "shopping", "nature", "free", "other"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_KIND_META: Record<ItemKind, { label: string; icon: LucideIcon; color: string }> = {
  flight: { label: "Flight", icon: Plane, color: "#4B7BA8" },
  train: { label: "Train", icon: TrainFront, color: "#4B7BA8" },
  bus: { label: "Bus", icon: Bus, color: "#4B7BA8" },
  ferry: { label: "Ferry", icon: Sailboat, color: "#4B7BA8" },
  car: { label: "Car", icon: CarFront, color: "#4B7BA8" },
  walk: { label: "Walk", icon: Footprints, color: "var(--accent)" },
  checkin: { label: "Hotel check-in", icon: Hotel, color: "#5A6B8C" },
  checkout: { label: "Hotel check-out", icon: DoorOpen, color: "#5A6B8C" },
  sight: { label: "Sight", icon: Landmark, color: "#E8532F" },
  museum: { label: "Museum", icon: Library, color: "#7C8DB5" },
  food: { label: "Food", icon: UtensilsCrossed, color: "#D9822B" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#C46A9A" },
  nature: { label: "Nature", icon: Mountain, color: "#0E7C7B" },
  free: { label: "Free time", icon: Sun, color: "var(--visited)" },
  other: { label: "Other", icon: Circle, color: "#9AA0A8" },
};

const TITLE_RULES: [RegExp, ItemKind][] = [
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

const PLACE_KIND: Record<string, ItemKind> = { sight: "sight", museum: "museum", food: "food", cafe: "food", nightlife: "food", nature: "nature", shopping: "shopping", stay: "checkin", transport: "train", activity: "sight" };

/**
 * One icon map for every place itinerary items are shown. The stored type is coarse
 * (activity, food, transport, stay, free), so the title and the linked place refine it:
 * "08:05 Flight Baku → Moscow" is a transport item and shows a plane.
 */
export function itemKind(item: { type: string; title?: string | null }, placeCategory?: string | null): ItemKind {
  const title = item.title ?? "";
  const fromTitle = TITLE_RULES.find(([re]) => re.test(title))?.[1];
  switch (item.type) {
    case "transport":
      return fromTitle && ["flight", "train", "bus", "ferry", "car", "walk"].includes(fromTitle) ? fromTitle : "train";
    case "stay":
      return fromTitle === "checkout" ? "checkout" : "checkin";
    case "food":
      return "food";
    case "free":
      return "free";
    default:
      if (fromTitle) return fromTitle;
      if (placeCategory && PLACE_KIND[placeCategory]) return PLACE_KIND[placeCategory];
      return item.type === "activity" ? "sight" : "other";
  }
}

export function itemIconMeta(item: { type: string; title?: string | null }, placeCategory?: string | null) {
  return ITEM_KIND_META[itemKind(item, placeCategory)];
}
