import "server-only";
import sharp from "sharp";
import { signPhotoPaths } from "@/lib/storage";
import { readMeta } from "@/lib/inspiration/model";
import type { BoardView, InspirationItemView, SuggestionView } from "@/lib/inspiration/view";
import type { PlaceCategory } from "@/lib/types";
import type { ServerSupabase } from "@/lib/supabase/server";
import { BUCKETS } from "@/lib/config";
import { extract } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { untrusted } from "@/lib/ai/sanitize";
import { searchPlaces, type GeoResult } from "@/lib/geocode";
import { safeFetch } from "@/lib/safe-fetch";
import { countryName } from "@/lib/countries";
import { todayIso } from "@/lib/dates";
import { isMissingSchema } from "@/actions/_util";
import { SOURCE_LABEL, type InspirationSource } from "@/lib/inspiration/model";
import {
  EXTRACTION_INSTRUCTIONS,
  extractionSchema,
  findDuplicate,
  matchTripCity,
  pickLocation,
  tidyExtracted,
  uniquePlaces,
  type ExistingPlace,
  type TripCity,
} from "@/lib/inspiration/matching";

export const MIGRATION_031 = "Inspiration and Events need one more SQL step: run supabase/migrations/031_inspiration_events.sql in the Supabase SQL editor, then try again.";

/** Throws the SQL-step message when the tables aren't there yet. */
export function check031<T extends { error: { code?: string; message: string } | null }>(res: T): T {
  if (res.error) throw new Error(isMissingSchema(res.error) ? MIGRATION_031 : res.error.message);
  return res;
}

/**
 * A private copy of a link's thumbnail (the site's own URL can expire or track): fetched with the same SSRF rules,
 * re-encoded to WebP (no metadata survives) and stored in the photos bucket. Null when it can't be fetched.
 */
export async function storeThumbnail(supabase: ServerSupabase, userId: string, itemId: string, url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await safeFetch(url, { accept: ["image"], maxBytes: 5 * 1024 * 1024 });
    const webp = await sharp(res.body, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 720, height: 720, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    const path = `${userId}/inspiration/${itemId}/thumb-${Date.now()}.webp`;
    const { error } = await supabase.storage.from(BUCKETS.photos).upload(path, webp, { contentType: "image/webp", upsert: true });
    return error ? null : path;
  } catch {
    return null;
  }
}

type ItemRow = {
  id: string;
  type: string;
  source: string;
  url: string | null;
  title: string | null;
  author: string | null;
  caption: string | null;
  note: string | null;
  image_path: string | null;
  trip_id: string | null;
  city_id: string | null;
};

/** My trip cities, with their country and trip, for matching suggestions. Sample trips are left out. */
export async function loadTripCities(supabase: ServerSupabase): Promise<(TripCity & { tripTitle: string })[]> {
  const { data } = await supabase.from("cities").select("id, name, lat, lng, arrive_date, trip_countries!inner(country_code, trip_id, arrive_date, trips!inner(title, is_sample))").limit(5000);
  type Row = { id: string; name: string; lat: number | null; lng: number | null; arrive_date: string | null; trip_countries: { country_code: string; trip_id: string; arrive_date: string | null; trips: { title: string; is_sample: boolean } } };
  return ((data ?? []) as unknown as Row[])
    .filter((c) => !c.trip_countries.trips.is_sample)
    .map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, countryCode: c.trip_countries.country_code, tripId: c.trip_countries.trip_id, arrive: c.arrive_date ?? c.trip_countries.arrive_date, tripTitle: c.trip_countries.trips.title }));
}

async function loadExistingPlaces(supabase: ServerSupabase): Promise<ExistingPlace[]> {
  const { data } = await supabase.from("places").select("id, name, lat, lng, cities(name)").limit(10000);
  return ((data ?? []) as unknown as { id: string; name: string; lat: number | null; lng: number | null; cities: { name: string } | null }[]).map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, cityName: p.cities?.name ?? null }));
}

async function screenshotBase64(supabase: ServerSupabase, path: string) {
  const { data, error } = await supabase.storage.from(BUCKETS.photos).download(path);
  if (error || !data) return null;
  // The stored copy is already small; sent as JPEG, which every model reads.
  const jpeg = await sharp(Buffer.from(await data.arrayBuffer())).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return jpeg.toString("base64");
}

/** The text the model reads: everything that came from outside is inside an untrusted block. */
function contentFor(item: ItemRow) {
  const parts: string[] = [];
  const label = SOURCE_LABEL[item.source as InspirationSource] ?? "Link";
  if (item.title) parts.push(untrusted(`${label} title`, item.title));
  if (item.author) parts.push(untrusted(`${label} author`, item.author));
  if (item.caption) parts.push(untrusted(item.source === "article" ? "article text" : `${label} caption or description`, item.caption));
  if (item.note) parts.push(untrusted("note saved with it", item.note));
  return parts.join("\n\n");
}

const geoKey = process.env.TOMTOM_API_KEY;

async function geocode(q: string, opts: { layer: "city" | "any"; country?: string | null; near?: { lat: number; lng: number } | null }): Promise<GeoResult[]> {
  const out = await searchPlaces(
    { q, layer: opts.layer, country: opts.country ?? undefined, lat: opts.near?.lat, lng: opts.near?.lng, poi: opts.layer === "any" && Boolean(opts.near) },
    { tomtomKey: geoKey, log: () => {} },
  );
  return out.results;
}

export type ExtractionOutcome = { state: "done" | "skipped" | "failed"; note: string | null; count: number };

/**
 * Runs AI place extraction for one item and stores the suggestions (pending). Nothing is added to places: each
 * suggestion waits for "Add as place" or "Link to existing". AI being off, without a key or over its limit is
 * "skipped" with the reason; the item itself is always kept.
 */
export async function runExtraction(supabase: ServerSupabase, itemId: string): Promise<ExtractionOutcome> {
  const item = check031(await supabase.from("inspiration_items").select("id, type, source, url, title, author, caption, note, image_path, trip_id, city_id").eq("id", itemId).single()).data as ItemRow;
  const text = contentFor(item);
  const image = item.image_path ? await screenshotBase64(supabase, item.image_path).catch(() => null) : null;
  if (!text.trim() && !image) {
    const note = "Nothing to read yet: paste the caption or add a screenshot, or add places by hand.";
    await supabase.from("inspiration_items").update({ extraction: "skipped", extraction_note: note }).eq("id", itemId);
    return { state: "skipped", note, count: 0 };
  }

  const [cities, existing] = await Promise.all([loadTripCities(supabase), loadExistingPlaces(supabase)]);
  const itemCity = item.city_id ? cities.find((c) => c.id === item.city_id) : null;
  const tripCities = item.trip_id ? cities.filter((c) => c.tripId === item.trip_id) : [];
  const context = [
    itemCity ? `The owner saved this for ${itemCity.name}, ${countryName(itemCity.countryCode)}: places without another city named are probably there.` : null,
    !itemCity && tripCities.length ? `The owner saved this for a trip to: ${[...new Set(tripCities.map((c) => `${c.name} (${c.countryCode})`))].join(", ")}.` : null,
  ]
    .filter(Boolean)
    .join("\n");

  let places;
  try {
    const res = await extract(supabase, { text: text || undefined, images: image ? [{ mediaType: "image/jpeg", base64: image }] : undefined }, extractionSchema, {
      feature: "inspiration",
      instructions: [context, image ? "The image is a screenshot the owner saved; read the places named or shown in it." : null, EXTRACTION_INSTRUCTIONS].filter(Boolean).join("\n\n"),
    });
    places = uniquePlaces(res.places.map(tidyExtracted));
  } catch (e) {
    const state = e instanceof AiError && ["no_key", "limit", "unset", "disabled", "migration"].includes(e.code) ? "skipped" : "failed";
    const note = e instanceof AiError ? e.message : "AI couldn't read this one. Add places by hand.";
    await supabase.from("inspiration_items").update({ extraction: state, extraction_note: note }).eq("id", itemId);
    return { state, note, count: 0 };
  }

  const today = todayIso();
  const cityCentres = new Map<string, { lat: number; lng: number } | null>();
  const centreOf = async (name: string | null, country: string | null, trip: TripCity | null) => {
    if (trip?.lat != null && trip.lng != null) return { lat: trip.lat, lng: trip.lng };
    if (!name) return null;
    const key = `${name}|${country ?? ""}`.toLowerCase();
    if (!cityCentres.has(key)) {
      const r = await geocode(name, { layer: "city", country }).catch(() => []);
      cityCentres.set(key, r[0] ? { lat: r[0].lat, lng: r[0].lng } : null);
    }
    return cityCentres.get(key)!;
  };

  const rows = [];
  // Searches run a few at a time; the first 20 places are located, the rest wait for "Needs location".
  for (let i = 0; i < places.length; i += 4) {
    const chunk = places.slice(i, i + 4);
    rows.push(
      ...(await Promise.all(
        chunk.map(async (p, j) => {
          const cityName = p.city ?? itemCity?.name ?? (tripCities.length === 1 ? tripCities[0]!.name : null);
          const country = p.country ?? (cityName && itemCity && cityName === itemCity.name ? itemCity.countryCode : null);
          const trip = matchTripCity(cityName, country, cities, { tripId: item.trip_id, today });
          let found: GeoResult | null = null;
          if (i + j < 20) {
            const centre = await centreOf(cityName, country ?? trip?.countryCode ?? null, trip);
            if (centre || cityName) {
              const results = await geocode(cityName && !centre ? `${p.name}, ${cityName}` : p.name, { layer: "any", country: country ?? trip?.countryCode ?? null, near: centre }).catch(() => []);
              found = pickLocation(p.name, results, centre);
            }
          }
          const dup = findDuplicate({ name: p.name, lat: found?.lat ?? null, lng: found?.lng ?? null, cityName: trip?.name ?? cityName }, existing);
          return {
            item_id: itemId,
            name: p.name,
            category: p.category,
            city_name: cityName,
            country_code: (country ?? trip?.countryCode ?? found?.countryCode ?? null)?.toUpperCase() ?? null,
            lat: found?.lat ?? null,
            lng: found?.lng ?? null,
            address: found?.address ?? null,
            why: p.why || null,
            quote: p.quote,
            confidence: p.confidence,
            needs_location: !found,
            city_id: trip?.id ?? null,
            match_place_id: dup?.id ?? null,
          };
        }),
      )),
    );
  }

  // A re-run replaces the suggestions still waiting; ones I added, linked or dismissed stay.
  await supabase.from("inspiration_suggestions").delete().eq("item_id", itemId).eq("status", "pending");
  const kept = check031(await supabase.from("inspiration_suggestions").select("name, status").eq("item_id", itemId)).data ?? [];
  const fresh = rows.filter((r) => !kept.some((k) => k.name.toLowerCase() === r.name.toLowerCase()));
  if (fresh.length) check031(await supabase.from("inspiration_suggestions").insert(fresh));
  const note = places.length ? null : "AI found no specific places in this one.";
  await supabase.from("inspiration_items").update({ extraction: "done", extraction_note: note }).eq("id", itemId);
  return { state: "done", note, count: fresh.length };
}

/* ------------------------------------------------------------------ loading for the screens */


export type InspirationData = { items: InspirationItemView[]; suggestions: SuggestionView[]; boards: BoardView[]; missing: boolean };

/**
 * Items (with signed thumbnail links) and their suggestions. With a trip or city, only the items saved for it or
 * with a suggestion in that city. `missing` is true until 031_inspiration_events.sql has run.
 */
export async function loadInspiration(supabase: ServerSupabase, filter: { tripId?: string; cityId?: string } = {}): Promise<InspirationData> {
  let q = supabase.from("inspiration_items").select("*").order("created_at", { ascending: false }).limit(1000);
  if (filter.tripId) q = q.eq("trip_id", filter.tripId);
  const [items, sugg, boards] = await Promise.all([q, supabase.from("inspiration_suggestions").select("*").limit(5000), filter.tripId || filter.cityId ? null : supabase.from("inspiration_boards").select("*").order("created_at")]);
  if (items.error) {
    if (isMissingSchema(items.error)) return { items: [], suggestions: [], boards: [], missing: true };
    throw new Error(items.error.message);
  }
  let rows = items.data ?? [];
  const suggestions: SuggestionView[] = (sugg.data ?? []).map((s) => ({
    id: s.id,
    itemId: s.item_id,
    name: s.name,
    category: s.category as PlaceCategory,
    cityName: s.city_name,
    countryCode: s.country_code,
    lat: s.lat,
    lng: s.lng,
    address: s.address,
    why: s.why,
    quote: s.quote,
    confidence: s.confidence === null ? null : Number(s.confidence),
    needsLocation: s.needs_location,
    cityId: s.city_id,
    matchPlaceId: s.match_place_id,
    placeId: s.place_id,
    status: s.status as SuggestionView["status"],
  }));
  if (filter.cityId) {
    const viaSuggestion = new Set(suggestions.filter((s) => s.cityId === filter.cityId).map((s) => s.itemId));
    const { data: all } = await supabase.from("inspiration_items").select("*").or(`city_id.eq.${filter.cityId}${viaSuggestion.size ? `,id.in.(${[...viaSuggestion].join(",")})` : ""}`).order("created_at", { ascending: false }).limit(200);
    rows = all ?? [];
  }
  const urls = await signPhotoPaths(supabase, rows.flatMap((r) => [r.thumb_path, r.image_path]));
  const ids = new Set(rows.map((r) => r.id));
  return {
    missing: false,
    items: rows.map((r) => ({
      id: r.id,
      type: r.type as InspirationItemView["type"],
      url: r.url,
      source: r.source as InspirationItemView["source"],
      title: r.title,
      author: r.author,
      thumbUrl: r.thumb_path ? (urls[r.thumb_path] ?? null) : null,
      imageUrl: r.image_path ? (urls[r.image_path] ?? null) : null,
      caption: r.caption,
      note: r.note,
      tags: r.tags ?? [],
      tripId: r.trip_id,
      cityId: r.city_id,
      boardId: r.board_id,
      status: r.status as InspirationItemView["status"],
      meta: readMeta(r.meta),
      extraction: r.extraction as InspirationItemView["extraction"],
      extractionNote: r.extraction_note,
      createdAt: r.created_at,
    })),
    suggestions: suggestions.filter((s) => ids.has(s.itemId) || (!filter.tripId && !filter.cityId)),
    boards: (boards?.data ?? []).map((b) => ({ id: b.id, name: b.name, tripId: b.trip_id, isDefault: b.is_default })),
  };
}
