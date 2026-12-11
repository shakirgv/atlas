import { tr } from "@/lib/i18n";
/** What the Inspiration screens render. Safe on the client. */
import type { InspirationMeta, InspirationSource, InspirationStatus, SuggestionStatus } from "@/lib/inspiration/model";
import type { PlaceCategory } from "@/lib/types";

export type InspirationItemView = {
  id: string;
  type: "link" | "screenshot" | "note";
  url: string | null;
  source: InspirationSource;
  title: string | null;
  author: string | null;
  thumbUrl: string | null;
  imageUrl: string | null;
  caption: string | null;
  note: string | null;
  tags: string[];
  tripId: string | null;
  cityId: string | null;
  boardId: string | null;
  status: InspirationStatus;
  meta: InspirationMeta;
  extraction: "done" | "skipped" | "failed" | null;
  extractionNote: string | null;
  createdAt: string;
};

export type SuggestionView = {
  id: string;
  itemId: string;
  name: string;
  category: PlaceCategory;
  cityName: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  why: string | null;
  quote: string | null;
  confidence: number | null;
  needsLocation: boolean;
  cityId: string | null;
  matchPlaceId: string | null;
  placeId: string | null;
  status: SuggestionStatus;
};

export type BoardView = { id: string; name: string; tripId: string | null; isDefault: boolean };
export type TripOption = { id: string; title: string; start: string | null; end: string | null; dream: boolean };
export type CityOption = { id: string; name: string; countryCode: string; tripId: string; tripTitle: string; lat: number | null; lng: number | null };
export type PlaceOption = { id: string; name: string; cityId: string; cityName: string | null };

/** Pending suggestions of an item, the ones the card counts as "to review". */
export const pendingOf = (list: SuggestionView[]) => list.filter((s) => s.status === "pending");

/** Free-text search over titles, notes, captions, authors and tags. */
export function matchesSearch(item: InspirationItemView, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [item.title, item.note, item.caption, item.author, item.url, ...item.tags].some((v) => v?.toLowerCase().includes(needle));
}

export type BoardFilters = {
  board: string | null;
  trip: string | null;
  city: string | null;
  source: InspirationSource | null;
  status: InspirationStatus | "active" | null;
  tag: string | null;
  pendingOnly: boolean;
  q: string;
};

export const NO_FILTERS: BoardFilters = { board: null, trip: null, city: null, source: null, status: "active", tag: null, pendingOnly: false, q: "" };

/** The items the filters keep. "active" hides archived items; an explicit status shows only that one. */
export function filterItems(items: InspirationItemView[], suggestions: SuggestionView[], f: BoardFilters) {
  const pending = new Set(pendingOf(suggestions).map((s) => s.itemId));
  return items.filter(
    (i) =>
      (!f.board || i.boardId === f.board) &&
      (!f.trip || i.tripId === f.trip) &&
      (!f.city || i.cityId === f.city || suggestions.some((s) => s.itemId === i.id && s.cityId === f.city)) &&
      (!f.source || i.source === f.source) &&
      (f.status === "active" ? i.status !== "archived" : !f.status || i.status === f.status) &&
      (!f.tag || i.tags.includes(f.tag)) &&
      (!f.pendingOnly || pending.has(i.id)) &&
      matchesSearch(i, f.q),
  );
}

/** The site an item came from, for its card ("YouTube", "travel.example"). */
export const sourceName = (item: Pick<InspirationItemView, "type" | "source" | "url" | "meta">): string => {
  if (item.type === "screenshot") return tr("inspiration.modeScreenshot");
  if (item.type === "note") return tr("inspiration.modeNote");
  if (item.source === "youtube") return tr("inspiration.sources.youtube");
  if (item.source === "tiktok") return tr("inspiration.sources.tiktok");
  if (item.source === "instagram") return tr("inspiration.sources.instagram");
  if (item.meta.siteName) return item.meta.siteName;
  try {
    return item.url ? new URL(item.url).hostname.replace(/^www\./, "") : tr("inspiration.modeLink");
  } catch {
    return tr("inspiration.modeLink");
  }
};

export function itemTitle(item: InspirationItemView) {
  return item.title || (item.type === "note" ? item.note?.split("\n")[0]?.slice(0, 80) : null) || sourceName(item);
}

