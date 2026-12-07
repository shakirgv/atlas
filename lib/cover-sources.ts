import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { USER_AGENT } from "@/lib/config";

/**
 * Where cover photos come from, and in which order.
 *
 * - country, city, trip: Unsplash, then the Wikipedia lookup.
 * - place: Foursquare, then Wikipedia articles near the place whose title matches its name,
 *   then Commons photos near it, then the Wikipedia name search, then Unsplash.
 *
 * A source whose key (UNSPLASH_ACCESS_KEY, FOURSQUARE_API_KEY) is missing is skipped. With
 * neither key set, the lookups are exactly the Wikipedia-only ones Atlas had before.
 */

export type CoverKind = "trip" | "country" | "city" | "place";
export type CoverCandidate = {
  url: string;
  thumb: string;
  title: string;
  attribution: string;
  /** Unsplash only: the links.download_location to call when this photo is used. */
  downloadLocation?: string;
};

/** What the lookups know about an entity. */
export type CoverTarget = {
  kind: CoverKind;
  /** Wikipedia queries, best first. */
  queries: string[];
  /** Plain search text for stock photo searches and the picker. */
  label: string;
  /** Places only. */
  place?: { name: string; city?: string | null; lat?: number | null; lng?: number | null };
};

/** Only these hosts may be fetched server-side (no open proxy). */
const FETCH_HOSTS = new Set([
  "en.wikipedia.org",
  "commons.wikimedia.org",
  "upload.wikimedia.org",
  "api.unsplash.com",
  "images.unsplash.com",
  "places-api.foursquare.com",
  "fastly.4sqi.net",
]);
/** Image hosts a cover may be downloaded from (the picker sends these back to us). */
const IMAGE_HOSTS = new Set(["upload.wikimedia.org", "images.unsplash.com", "fastly.4sqi.net"]);

const UNSPLASH_API = "https://api.unsplash.com";
const FOURSQUARE_API = "https://places-api.foursquare.com";
const FOURSQUARE_VERSION = "2025-06-17";
const UTM = "utm_source=atlas&utm_medium=referral";

export const PICKER_LIMIT = 12;

const unsplashKey = () => process.env.UNSPLASH_ACCESS_KEY?.trim() || null;
const foursquareKey = () => process.env.FOURSQUARE_API_KEY?.trim() || null;
/** False when neither provider key is set: then everything works as it did before. */
export const hasProviderKeys = () => Boolean(unsplashKey() || foursquareKey());

export function isAllowedFetchUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && FETCH_HOSTS.has(u.hostname) && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

export function isAllowedImageUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && IMAGE_HOSTS.has(u.hostname) && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

/** An Unsplash download-tracking URL: https://api.unsplash.com/photos/{id}/download… */
export function isUnsplashDownloadLocation(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "api.unsplash.com" && !u.port && /^\/photos\/[\w-]+\/download\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * Background enrichment runs the normal lookups inside `coverFetch.run(meteredFetch, …)`, so its calls are
 * counted and capped without a second way of fetching covers. Outside that, plain fetch.
 */
export const coverFetch = new AsyncLocalStorage<(input: string, init?: RequestInit) => Promise<Response>>();

/** fetch, but only to the allowlisted hosts. */
export async function safeFetch(url: string, init: { headers?: Record<string, string>; timeoutMs?: number; revalidate?: number } = {}) {
  if (!isAllowedFetchUrl(url)) throw new Error("Blocked host");
  const run = coverFetch.getStore() ?? fetch;
  return run(url, {
    headers: { "User-Agent": USER_AGENT, ...init.headers },
    ...(init.revalidate ? { next: { revalidate: init.revalidate } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(init.timeoutMs ?? 8000),
  });
}

const CACHE_MS = 1000 * 60 * 60 * 12;
const lookupCache = new Map<string, { at: number; value: CoverCandidate | null }>();
/** Provider results; only hits are stored, so a miss or a rate limit is retried later. */
const hitCache = new Map<string, { at: number; value: CoverCandidate[] }>();

async function cachedHits(key: string, load: () => Promise<CoverCandidate[]>) {
  const cached = hitCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  let value: CoverCandidate[] = [];
  try {
    value = await load();
  } catch {
    value = [];
  }
  if (value.length) hitCache.set(key, { at: Date.now(), value });
  return value;
}

/** For tests. */
export function clearCoverCaches() {
  lookupCache.clear();
  hitCache.clear();
}

// ---------------------------------------------------------------- Wikipedia / Commons

const wikiGet = (url: string) => safeFetch(url, { headers: { "Api-User-Agent": USER_AGENT, Accept: "application/json" }, revalidate: 86400 });

type Summary = {
  type?: string;
  title?: string;
  originalimage?: { source: string; width: number; height: number };
  thumbnail?: { source: string };
  content_urls?: { desktop?: { page?: string } };
};

function looksLikeMapOrFlag(src: string) {
  return /(flag|locator|location|map|coat_of_arms|emblem|seal|\.svg)/i.test(src);
}

async function summary(title: string): Promise<CoverCandidate | null> {
  const res = await wikiGet(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}?redirect=true`);
  if (!res.ok) return null;
  const json = (await res.json()) as Summary;
  if (json.type === "disambiguation") return null;
  const src = json.originalimage?.source ?? json.thumbnail?.source;
  if (!src || looksLikeMapOrFlag(src)) return null;
  return {
    url: src,
    thumb: json.thumbnail?.source ?? src,
    title: json.title ?? title,
    attribution: `Photo via Wikipedia — “${json.title ?? title}” (${json.content_urls?.desktop?.page ?? "en.wikipedia.org"}). See the file page on Wikimedia Commons for author and license.`,
  };
}

async function searchTitle(query: string): Promise<string | null> {
  const res = await wikiGet(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=${encodeURIComponent(query)}`);
  if (!res.ok) return null;
  const json = (await res.json()) as { query?: { search?: { title: string }[] } };
  return json.query?.search?.[0]?.title ?? null;
}

/** Wikipedia summary image for the first query that hits (direct title, then search). */
export async function findWikiImage(queries: string[]): Promise<CoverCandidate | null> {
  for (const q of queries) {
    const key = q.toLowerCase();
    const cached = lookupCache.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) {
      if (cached.value) return cached.value;
      continue;
    }
    let hit: CoverCandidate | null = null;
    try {
      hit = await summary(q);
      if (!hit) {
        const title = await searchTitle(q);
        if (title) hit = await summary(title);
      }
    } catch {
      hit = null;
    }
    lookupCache.set(key, { at: Date.now(), value: hit });
    if (hit) return hit;
  }
  return null;
}

type CommonsInfo = { url: string; thumburl?: string; mime?: string; extmetadata?: Record<string, { value?: string }> };
type CommonsResponse = { query?: { pages?: Record<string, { title: string; index?: number; imageinfo?: CommonsInfo[] }> } };

export function parseCommons(json: CommonsResponse, limit: number): CoverCandidate[] {
  const pages = Object.values(json.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const strip = (s?: string) => (s ?? "").replace(/<[^>]+>/g, "").trim();
  const out: CoverCandidate[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info || !/^image\/(jpeg|png|webp)$/.test(info.mime ?? "")) continue;
    if (looksLikeMapOrFlag(info.url)) continue;
    const artist = strip(info.extmetadata?.Artist?.value) || "Unknown author";
    const license = strip(info.extmetadata?.LicenseShortName?.value) || "see Commons";
    out.push({
      url: info.url,
      thumb: info.thumburl ?? info.url,
      title: p.title.replace(/^File:/, ""),
      attribution: `${artist} · ${license} · Wikimedia Commons (${p.title})`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

const COMMONS_INFO = "&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=640";

/** Wikimedia Commons image search. */
export async function commonsCandidates(query: string, limit = 8): Promise<CoverCandidate[]> {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=16" +
    `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}${COMMONS_INFO}`;
  const res = await wikiGet(url);
  if (!res.ok) return [];
  return parseCommons((await res.json()) as CommonsResponse, limit);
}

/** Commons photos taken within ~500 m of a point. */
export async function commonsNearby(lat: number, lng: number, limit = 8): Promise<CoverCandidate[]> {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=geosearch&ggsnamespace=6&ggsradius=500&ggslimit=20" +
    `&ggscoord=${lat}|${lng}${COMMONS_INFO}`;
  const res = await wikiGet(url);
  if (!res.ok) return [];
  return parseCommons((await res.json()) as CommonsResponse, limit);
}

const STOP = new Set(["the", "and", "of", "de", "la", "le", "el", "di", "da", "du", "des", "del", "der", "den", "von", "at", "in", "on"]);
const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w));

/** A loose title match: one contains the other, or at least half the place's words are in the title. */
export function looselyMatches(placeName: string, title: string) {
  const a = words(placeName);
  const b = words(title);
  if (!a.length || !b.length) return false;
  const aj = a.join(" ");
  const bj = b.join(" ");
  if (aj.includes(bj) || bj.includes(aj)) return true;
  const set = new Set(b);
  const shared = a.filter((w) => set.has(w)).length;
  return shared > 0 && shared >= Math.ceil(a.length / 2);
}

/** Summary images of Wikipedia articles within ~500 m whose title loosely matches the place. */
export async function wikiNearby(name: string, lat: number, lng: number, limit = 2): Promise<CoverCandidate[]> {
  const res = await wikiGet(`https://en.wikipedia.org/w/api.php?action=query&format=json&list=geosearch&gsradius=500&gslimit=20&gscoord=${lat}|${lng}`);
  if (!res.ok) return [];
  const json = (await res.json()) as { query?: { geosearch?: { title: string; dist?: number }[] } };
  const titles = (json.query?.geosearch ?? []).filter((g) => looselyMatches(name, g.title)).map((g) => g.title);
  const out: CoverCandidate[] = [];
  for (const t of titles.slice(0, 4)) {
    const hit = await summary(t).catch(() => null);
    if (hit) out.push(hit);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------- Unsplash

type UnsplashPhoto = {
  id: string;
  description?: string | null;
  alt_description?: string | null;
  urls?: { raw?: string; full?: string; regular?: string; small?: string };
  links?: { html?: string; download_location?: string };
  user?: { name?: string; username?: string; links?: { html?: string } };
};

const withUtm = (url: string) => `${url}${url.includes("?") ? "&" : "?"}${UTM}`;

export function parseUnsplash(json: { results?: UnsplashPhoto[] }, fallbackTitle: string): CoverCandidate[] {
  const out: CoverCandidate[] = [];
  for (const p of json.results ?? []) {
    const url = p.urls?.full ?? p.urls?.regular;
    if (!p.id || !url || !isAllowedImageUrl(url)) continue;
    const name = p.user?.name?.trim() || p.user?.username || "an Unsplash photographer";
    const profile = p.user?.links?.html ?? (p.user?.username ? `https://unsplash.com/@${p.user.username}` : null);
    const location = p.links?.download_location;
    out.push({
      url,
      thumb: p.urls?.small ?? p.urls?.regular ?? url,
      title: (p.description || p.alt_description || fallbackTitle).slice(0, 300),
      attribution: [`Photo by ${name} on Unsplash`, profile ? withUtm(profile) : null, withUtm("https://unsplash.com/")].filter(Boolean).join(" · "),
      downloadLocation: location && isUnsplashDownloadLocation(location) ? location : `${UNSPLASH_API}/photos/${encodeURIComponent(p.id)}/download`,
    });
  }
  return out;
}

/** Unsplash landscape search; [] without a key, on 403/429 or any error. */
export async function unsplashSearch(query: string, perPage = 5): Promise<CoverCandidate[]> {
  const key = unsplashKey();
  const q = query.trim();
  if (!key || !q) return [];
  return cachedHits(`unsplash:${perPage}:${q.toLowerCase()}`, async () => {
    const url = `${UNSPLASH_API}/search/photos?query=${encodeURIComponent(q)}&orientation=landscape&content_filter=high&per_page=${perPage}`;
    const res = await safeFetch(url, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1", Accept: "application/json" } });
    if (!res.ok) return [];
    return parseUnsplash((await res.json()) as { results?: UnsplashPhoto[] }, q);
  });
}

/** Unsplash requires this call whenever one of its photos is used. Best effort. */
export async function trackUnsplashDownload(location: string) {
  const key = unsplashKey();
  if (!key || !isUnsplashDownloadLocation(location)) return;
  try {
    await safeFetch(location, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" } });
  } catch {
    // Not worth failing a saved cover over.
  }
}

// ---------------------------------------------------------------- Foursquare

type FsqPhoto = { id?: string; fsq_photo_id?: string; prefix?: string; suffix?: string; width?: number; height?: number };
type FsqPlace = { fsq_place_id?: string; name?: string };

/** prefix + size + suffix, scaled to fit inside max×max (sizes may not exceed the original). */
export function foursquarePhotoUrl(p: FsqPhoto, max: number) {
  if (!p.prefix || !p.suffix) return null;
  const w = p.width ?? 0;
  const h = p.height ?? 0;
  let size = "original";
  if (w > 0 && h > 0 && Math.max(w, h) > max) {
    const s = max / Math.max(w, h);
    size = `${Math.max(1, Math.round(w * s))}x${Math.max(1, Math.round(h * s))}`;
  }
  const url = `${p.prefix}${size}${p.suffix}`;
  return isAllowedImageUrl(url) ? url : null;
}

export function parseFoursquarePhotos(photos: FsqPhoto[], placeName: string): CoverCandidate[] {
  const usable = photos.filter((p) => (p.width ?? 0) >= 400 && (p.height ?? 0) >= 300);
  // Landscape first (covers are wide), otherwise keep Foursquare's popularity order.
  const ordered = [...usable.filter((p) => (p.width ?? 0) >= (p.height ?? 0)), ...usable.filter((p) => (p.width ?? 0) < (p.height ?? 0))];
  const out: CoverCandidate[] = [];
  for (const p of ordered) {
    const url = foursquarePhotoUrl(p, 1920);
    const thumb = foursquarePhotoUrl(p, 480);
    if (!url || !thumb) continue;
    out.push({ url, thumb, title: placeName, attribution: "Photo via Foursquare" });
  }
  return out;
}

const fsqHeaders = (key: string) => ({ Authorization: `Bearer ${key}`, "X-Places-Api-Version": FOURSQUARE_VERSION, Accept: "application/json" });

/** Photos of the Foursquare place that best matches; [] without a key or on any error. */
export async function foursquarePhotos(place: NonNullable<CoverTarget["place"]>, limit = 12): Promise<CoverCandidate[]> {
  const key = foursquareKey();
  const name = place.name.trim();
  if (!key || !name) return [];
  const hasLl = typeof place.lat === "number" && typeof place.lng === "number";
  if (!hasLl && !place.city) return [];
  const where = hasLl ? `ll=${place.lat},${place.lng}&radius=300` : `near=${encodeURIComponent(place.city!)}`;
  return cachedHits(`fsq:${limit}:${name.toLowerCase()}:${hasLl ? `${place.lat},${place.lng}` : place.city!.toLowerCase()}`, async () => {
    const res = await safeFetch(`${FOURSQUARE_API}/places/search?query=${encodeURIComponent(name)}&${where}&limit=3&fields=fsq_place_id,name`, { headers: fsqHeaders(key) });
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: FsqPlace[] };
    const results = (json.results ?? []).filter((r) => r.fsq_place_id);
    const match = results.find((r) => r.name && looselyMatches(name, r.name)) ?? results[0];
    if (!match?.fsq_place_id) return [];
    const photosRes = await safeFetch(`${FOURSQUARE_API}/places/${encodeURIComponent(match.fsq_place_id)}/photos?limit=50&sort=POPULAR`, { headers: fsqHeaders(key) });
    if (!photosRes.ok) return [];
    const photos = (await photosRes.json()) as FsqPhoto[] | { results?: FsqPhoto[] };
    return parseFoursquarePhotos(Array.isArray(photos) ? photos : (photos.results ?? []), match.name ?? name).slice(0, limit);
  });
}

// ---------------------------------------------------------------- Order

const placeStock = (t: CoverTarget) => (t.place?.city ? `${t.place.name} ${t.place.city}` : t.label);
const coords = (t: CoverTarget) =>
  t.place && typeof t.place.lat === "number" && typeof t.place.lng === "number" ? { lat: t.place.lat, lng: t.place.lng } : null;

/** The one cover to store automatically, or null. */
export async function findCover(target: CoverTarget): Promise<CoverCandidate | null> {
  if (!hasProviderKeys()) return findWikiImage(target.queries);
  const first = (list: CoverCandidate[]) => list[0] ?? null;
  const steps: (() => Promise<CoverCandidate | null>)[] =
    target.kind === "place" && target.place
      ? [
          async () => first(await foursquarePhotos(target.place!, 1)),
          async () => {
            const c = coords(target);
            return c ? first(await wikiNearby(target.place!.name, c.lat, c.lng, 1)) : null;
          },
          async () => {
            const c = coords(target);
            return c ? first(await commonsNearby(c.lat, c.lng, 1)) : null;
          },
          () => findWikiImage(target.queries),
          async () => first(await unsplashSearch(placeStock(target))),
        ]
      : [async () => first(await unsplashSearch(target.label)), () => findWikiImage(target.queries)];
  for (const step of steps) {
    const hit = await step().catch(() => null);
    if (hit) return hit;
  }
  return null;
}

/** Picker candidates, best first, up to 12. `query` is what the person typed (if anything). */
export async function pickerCandidates(target: CoverTarget, query?: string): Promise<CoverCandidate[]> {
  if (!hasProviderKeys()) return commonsCandidates(query ?? target.label);
  const q = query?.trim() || target.label;
  const custom = q.toLowerCase() !== target.label.toLowerCase();
  const c = coords(target);
  const sources: (() => Promise<CoverCandidate[]>)[] =
    target.kind === "place" && target.place && !custom
      ? [
          () => foursquarePhotos(target.place!, 6),
          () => (c ? wikiNearby(target.place!.name, c.lat, c.lng, 2) : Promise.resolve([])),
          () => (c ? commonsNearby(c.lat, c.lng, 4) : Promise.resolve([])),
          async () => {
            const hit = await findWikiImage(target.queries);
            return hit ? [hit] : [];
          },
          () => commonsCandidates(q, 6),
          () => unsplashSearch(placeStock(target), 6),
        ]
      : [() => unsplashSearch(q, 8), () => commonsCandidates(q, 8)];
  const out: CoverCandidate[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    if (out.length >= PICKER_LIMIT) break;
    const list = await source().catch(() => [] as CoverCandidate[]);
    for (const item of list) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      out.push(item);
      if (out.length >= PICKER_LIMIT) break;
    }
  }
  return out;
}
