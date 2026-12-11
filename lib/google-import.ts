import { tr } from "@/lib/i18n";
/**
 * Reading a Google Maps export in the browser: Takeout "Saved Places.json" (GeoJSON), My Maps KML or KMZ, and the
 * CSV of a saved list. Nothing here sends the file anywhere. Pure, so every format and edge is tested.
 */
import { haversineKm } from "@/lib/utils";
import { normalizeName } from "@/lib/normalize-name";
import type { PlaceCategory } from "@/lib/types";

export const MAX_IMPORT_ROWS = 1000;

export type ImportRow = {
  /** Position in the file, 1-based, for messages. */
  index: number;
  name: string;
  note: string | null;
  /** The Google Maps link of the place, when the file has one. */
  url: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
};

export type ParseResult = { rows: ImportRow[]; truncated: boolean; format: "geojson" | "kml" | "kmz" | "csv" };

const clean = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
};

const validPin = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/* -------------------------------------------------------------- URLs */

/** Coordinates written into a Google Maps link: /@lat,lng, !3dlat!4dlng, ?q=lat,lng or ll=lat,lng. Null when it has none. */
export function coordsFromUrl(url: string | null | undefined): { lat: number; lng: number } | null {
  if (!url) return null;
  let text = url;
  try {
    text = decodeURIComponent(url);
  } catch {
    // keep the raw text
  }
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const patterns = [new RegExp(`!3d${num}!4d${num}`), new RegExp(`@${num},${num}`), new RegExp(`[?&](?:q|ll|query|center)=${num},\\s*${num}`)];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && validPin(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return null;
}

/* ----------------------------------------------------------- GeoJSON */

type Json = Record<string, unknown>;
const asObj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);

export function parseGeoJson(text: string): ImportRow[] {
  const data = asObj(JSON.parse(text));
  const features = Array.isArray(data?.features) ? (data!.features as unknown[]) : data?.type === "Feature" ? [data] : [];
  const rows: ImportRow[] = [];
  for (const f of features) {
    const feature = asObj(f);
    const props = asObj(feature?.properties) ?? {};
    const loc = asObj(props.Location) ?? asObj(props.location) ?? {};
    const geometry = asObj(feature?.geometry);
    const coords = geometry?.type === "Point" && Array.isArray(geometry.coordinates) ? (geometry.coordinates as number[]) : null;
    const url = clean(props["Google Maps URL"]) ?? clean(props.google_maps_url) ?? clean(props.url) ?? clean(props.URL);
    const name = clean(props.Title) ?? clean(props.title) ?? clean(props.name) ?? clean(props.Name) ?? clean(loc["Business Name"]);
    if (!name) continue;
    let pin: { lat: number; lng: number } | null = null;
    if (coords && validPin(Number(coords[1]), Number(coords[0]))) pin = { lat: Number(coords[1]), lng: Number(coords[0]) };
    // Takeout writes missing coordinates as 0,0 and keeps the real ones in the link or in "Geo Coordinates".
    if (!pin) {
      const geo = asObj(loc["Geo Coordinates"]);
      if (geo && validPin(Number(geo.Latitude), Number(geo.Longitude))) pin = { lat: Number(geo.Latitude), lng: Number(geo.Longitude) };
    }
    pin ??= coordsFromUrl(url);
    rows.push({ index: rows.length + 1, name, note: clean(props.Comment) ?? clean(props.comment) ?? clean(props.Note) ?? clean(props.description), url, address: clean(loc.Address) ?? clean(loc.address), lat: pin?.lat ?? null, lng: pin?.lng ?? null });
  }
  return rows;
}

/* --------------------------------------------------------------- KML */

const unescapeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? unescapeXml(m[1]!) : null;
};

export function parseKml(text: string): ImportRow[] {
  const rows: ImportRow[] = [];
  for (const m of text.matchAll(/<Placemark(?:\s[^>]*)?>([\s\S]*?)<\/Placemark>/gi)) {
    const block = m[1]!;
    const name = clean(tag(block, "name"));
    if (!name) continue;
    const point = /<Point(?:\s[^>]*)?>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(block);
    const [lng, lat] = (point?.[1] ?? "").trim().split(/[\s,]+/).map(Number);
    const description = clean(tag(block, "description"));
    const url = description ? (/https?:\/\/\S+/.exec(description)?.[0] ?? null) : null;
    const pin = point && validPin(lat!, lng!) ? { lat: lat!, lng: lng! } : coordsFromUrl(url);
    rows.push({ index: rows.length + 1, name, note: description && !url ? description : description?.replace(url ?? "", "").trim() || null, url, address: clean(tag(block, "address")), lat: pin?.lat ?? null, lng: pin?.lng ?? null });
  }
  return rows;
}

/* --------------------------------------------------------------- KMZ */

/**
 * A KMZ is a zip with a doc.kml in it. Reads the central directory, then the first .kml entry, stored or deflated.
 * Uses the browser's own DecompressionStream, so no library is needed.
 */
export async function kmlFromKmz(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(tr("lib.googleImport.notValidKmzFile"));
  const entries = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let n = 0; n < entries; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressed = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.kml$/i.test(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + compressed);
    if (method === 0) return new TextDecoder().decode(data);
    if (method !== 8) throw new Error(tr("lib.googleImport.kmzUsesCompressionAtlasCant"));
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new TextDecoder().decode(await new Response(stream).arrayBuffer());
  }
  throw new Error(tr("lib.googleImport.noKmlFoundInsideKmz"));
}

/* --------------------------------------------------------------- CSV */

/** One CSV record per line, quotes and doubled quotes respected, a newline inside quotes kept. */
export function parseCsvRecords(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((v) => v.trim())) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim())) out.push(row);
  return out;
}

export function parseCsv(text: string): ImportRow[] {
  const records = parseCsvRecords(text);
  const head = (records[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iTitle = col("title", "name");
  const iNote = col("note", "notes", "comment");
  const iUrl = col("url", "link", "google maps url");
  const iAddr = col("address");
  const iLat = col("lat", "latitude");
  const iLng = col("lng", "lon", "long", "longitude");
  if (iTitle < 0) return [];
  const rows: ImportRow[] = [];
  for (const rec of records.slice(1)) {
    const name = clean(rec[iTitle]);
    if (!name) continue;
    const url = iUrl >= 0 ? clean(rec[iUrl]) : null;
    const lat = iLat >= 0 ? Number(rec[iLat]) : NaN;
    const lng = iLng >= 0 ? Number(rec[iLng]) : NaN;
    const pin = validPin(lat, lng) ? { lat, lng } : coordsFromUrl(url);
    rows.push({ index: rows.length + 1, name, note: iNote >= 0 ? clean(rec[iNote]) : null, url, address: iAddr >= 0 ? clean(rec[iAddr]) : null, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
  }
  return rows;
}

/* ------------------------------------------------------------ Entry */

export const IMPORT_ACCEPT = ".json,.geojson,.kml,.kmz,.csv,application/json,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,text/csv";

/** Reads a file by what it is: the extension first, then what it starts with. The first 1000 rows are kept. */
export async function parseImportFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<ParseResult> {
  const buffer = await file.arrayBuffer();
  const lower = file.name.toLowerCase();
  const head = new TextDecoder().decode(buffer.slice(0, 400)).trimStart();
  const isZip = new Uint8Array(buffer.slice(0, 2)).join(",") === "80,75";
  let format: ParseResult["format"];
  let rows: ImportRow[];
  if (lower.endsWith(".kmz") || isZip) {
    format = "kmz";
    rows = parseKml(await kmlFromKmz(buffer));
  } else {
    const text = new TextDecoder().decode(buffer);
    if (lower.endsWith(".kml") || head.startsWith("<")) {
      format = "kml";
      rows = parseKml(text);
    } else if (lower.endsWith(".json") || lower.endsWith(".geojson") || head.startsWith("{")) {
      format = "geojson";
      rows = parseGeoJson(text);
    } else {
      format = "csv";
      rows = parseCsv(text);
    }
  }
  return { rows: rows.slice(0, MAX_IMPORT_ROWS), truncated: rows.length > MAX_IMPORT_ROWS, format };
}

/* ------------------------------------------------- Guesses and checks */

const CATEGORY_WORDS: [PlaceCategory, RegExp][] = [
  ["cafe", /\b(cafe|café|coffee|kaffee|espresso|bakery|patisserie|tea ?house)\b/i],
  ["nightlife", /\b(bar|pub|club|nightclub|lounge|brewery|cocktail)\b/i],
  ["food", /\b(restaurant|bistro|pizzeria|trattoria|grill|kitchen|diner|sushi|ramen|steakhouse|eatery|food)\b/i],
  ["museum", /\b(museum|gallery|exhibition)\b/i],
  ["stay", /\b(hotel|hostel|motel|apartments?|resort|inn|guesthouse|b&b)\b/i],
  ["transport", /\b(airport|station|terminal|metro|railway)\b/i],
  ["shopping", /\b(mall|market|shop|store|boutique|bazaar|supermarket)\b/i],
  ["nature", /\b(park|garden|lake|beach|mountain|waterfall|forest|island|trail|viewpoint)\b/i],
  ["sight", /\b(cathedral|church|temple|mosque|castle|palace|tower|square|monument|memorial|fortress|kremlin|bridge|ruins|old town)\b/i],
  ["activity", /\b(theatre|theater|cinema|spa|zoo|aquarium|stadium|tour|amusement|bowling)\b/i],
];

/** A guess from the name and note, in our categories. "Other" when nothing fits, so nothing is mislabelled. */
export function guessCategory(name: string, note?: string | null): PlaceCategory {
  const text = `${name} ${note ?? ""}`;
  return CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? "other";
}

/** The trip city closest to a pin, within `maxKm`. Null when none is near, so the person picks. */
export function nearestCity<C extends { id: string; lat: number | null; lng: number | null }>(pin: { lat: number; lng: number }, cities: C[], maxKm = 80): C | null {
  let best: { city: C; km: number } | null = null;
  for (const c of cities) {
    if (c.lat == null || c.lng == null) continue;
    const km = haversineKm(pin, { lat: c.lat, lng: c.lng });
    if (km <= maxKm && (!best || km < best.km)) best = { city: c, km };
  }
  return best?.city ?? null;
}

type Existing = { city_id: string; name: string; lat: number | null; lng: number | null };

/** A row already saved in the city, by name (case and accent blind) or by a pin within 100 m. */
export function isDuplicateOf(row: { name: string; lat: number | null; lng: number | null }, cityId: string, existing: Existing[]): boolean {
  const key = normalizeName(row.name).replace(/\s+/g, "");
  return existing.some((e) => {
    if (e.city_id !== cityId) return false;
    if (key && normalizeName(e.name).replace(/\s+/g, "") === key) return true;
    return row.lat != null && row.lng != null && e.lat != null && e.lng != null && haversineKm({ lat: row.lat, lng: row.lng }, { lat: e.lat, lng: e.lng }) <= 0.1;
  });
}

/** The note kept with an imported place: Google's own note, then where it came from. */
export const IMPORT_SOURCE = "Imported from Google Maps";
