import { tr } from "@/lib/i18n";
/**
 * Map posters (the Export dialog): what goes on them and where. Pure, so the SVG preview, the PNG/SVG
 * files and the video overlays all come from the same plan, and tests can check it.
 */
import { formatDate, fmtNumber as fmtNum } from "@/lib/format";
import { geoMercator, type GeoProjection } from "d3-geo";
import { worldMercator } from "@/lib/map-camera";
import { fmtRangeCompact } from "@/lib/dates";
import { exportStats, type ExportLayers } from "@/lib/map-export";
import { mapStatusOf, strongerMapStatus, type MapStatus } from "@/lib/map-status";
import type { MapTrip } from "@/lib/map-trips";
import { nightsOf, tripTotals } from "@/lib/trip-legs";
import type { MapCity, RoutePoint } from "@/components/map/world-map";

export type PosterTemplate = "minimal" | "postcard" | "boarding";
export const POSTER_TEMPLATES: Record<PosterTemplate, { label: string; hint: string }> = {
  minimal: { get label() { return tr("map.poster.templates.minimal"); }, get hint() { return tr("map.poster.templates.minimalHint"); } },
  postcard: { get label() { return tr("map.poster.templates.postcard"); }, get hint() { return tr("map.poster.templates.postcardHint"); } },
  boarding: { get label() { return tr("map.poster.templates.boarding"); }, get hint() { return tr("map.poster.templates.boardingHint"); } },
};

export type Framing = "trip" | "world";

/** What the map draws, and which details the poster carries. */
export type PosterShow = ExportLayers & { dream: boolean; stats: boolean; legend: boolean; dates: boolean; cityList: boolean; tripStats: boolean; photos: boolean };

export type PosterLeg = { from: string; to: string; fromCode: string; toCode: string; date: string | null; time: string | null; mode: string | null; booked: boolean; ret: boolean };

export type PosterData = {
  title: string;
  /** "18–25 Mar 2027"; null when the trips have no dates. */
  dates: string | null;
  /** The stamp's date parts. */
  stamp: { month: string; year: string } | null;
  stays: { name: string; nights: number | null }[];
  tripStats: { km: number; cities: number; days: number | null } | null;
  /** "23 countries · 12% of the world" */
  worldStats: string[];
  states: Record<string, MapStatus>;
  routes: RoutePoint[][];
  cities: MapCity[];
  legs: PosterLeg[];
  /** What "Fit to trip" frames: the stops and home. */
  framePoints: { lat: number; lng: number }[];
  photos: string[];
};

export const fmtNumber = (n: number) => fmtNum(Math.round(n), 0);

/** A three-letter code for a place, boarding-pass style: "Almaty" → "ALM", "New York" → "NYO". */
export function placeCode(name: string) {
  const letters = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  return (letters + "XXX").slice(0, 3);
}

/** "18–25 Mar 2027": the compact range, with the year once. */
export function posterDates(first: string | null, last: string | null) {
  const range = fmtRangeCompact(first, last);
  if (!range) return null;
  return /\d{4}/.test(range) ? range : `${range} ${(first ?? last)!.slice(0, 4)}`;
}

/** Everything a poster can show for these trips (one trip, or several for "All trips"). */
export function posterData(trips: MapTrip[], opts: { title: string; selectedPhotos?: string[] }): PosterData {
  const states: Record<string, MapStatus> = {};
  for (const t of trips) for (const c of t.countries) states[c.code] = strongerMapStatus(states[c.code], mapStatusOf(c.status, t.dream));
  const countries = trips.flatMap((t) => t.countries.map((c) => ({ code: c.code, status: mapStatusOf(c.status, t.dream) })));
  const legs = trips.flatMap((t) => t.legs);
  const totals = tripTotals(legs);
  const starts = trips.flatMap((t) => [t.start, ...t.countries.map((c) => c.arrive)]).filter((d): d is string => Boolean(d)).sort();
  const ends = trips.flatMap((t) => [t.end, ...t.countries.map((c) => c.depart)]).filter((d): d is string => Boolean(d)).sort();
  const first = starts[0] ?? null;
  const last = ends.at(-1) ?? null;
  const days = first && last ? (nightsOf(first, last) ?? 0) + 1 : null;
  const seen = new Set<string>();
  const stays = legs.flatMap((l) => (l.to.home || seen.has(l.to.key) ? [] : (seen.add(l.to.key), [{ name: l.to.name, nights: l.to.nights }])));
  const routes = trips.map((t) => t.route).filter((r) => r.length > 1);
  const pts = routes.flat().map((p) => ({ lat: p.lat, lng: p.lng }));
  const firstDate = first ? new Date(`${first}T00:00:00`) : null;
  return {
    title: opts.title,
    dates: posterDates(first, last),
    stamp: firstDate ? { month: formatDate(firstDate, "LLL").toLocaleUpperCase(), year: String(firstDate.getFullYear()) } : null,
    stays,
    tripStats: legs.length ? { km: totals.km, cities: totals.cities, days } : null,
    worldStats: exportStats(countries, stays.length),
    states,
    routes,
    cities: trips.flatMap((t) => t.cities),
    legs: legs.map((l) => ({ from: l.from.name, to: l.to.name, fromCode: placeCode(l.from.name), toCode: placeCode(l.to.name), date: l.date, time: l.time, mode: l.mode, booked: l.booking === "booked", ret: l.isReturn })),
    framePoints: pts,
    photos: (opts.selectedPhotos ?? []).slice(0, 4),
  };
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Text and spacing scale with the image width: the same poster reads the same at any resolution. */
export function posterUnit(W: number, H: number) {
  return W / (W > H * 1.2 ? 1600 : 1080);
}

/** Map projection for a rectangle: the whole world, or fitted to the trip with room around it. */
export function posterProjection(rect: Rect, framing: Framing, points: { lat: number; lng: number }[]): GeoProjection {
  const inner = (pad: number): [[number, number], [number, number]] => [
    [rect.x + pad, rect.y + pad],
    [rect.x + rect.w - pad, rect.y + rect.h - pad],
  ];
  const clip = inner(0);
  if (framing === "world" || points.length === 0) return worldMercator(rect, Math.min(rect.w, rect.h) * 0.03);
  // Centre on the trip's middle longitude, so a trip across the date line stays in one piece.
  const lngs = points.map((p) => p.lng);
  const mid = circularMean(lngs);
  const pad = Math.min(rect.w, rect.h) * 0.12;
  const p = geoMercator().rotate([-mid, 0]);
  p.fitExtent(inner(pad), { type: "MultiPoint", coordinates: points.map((q) => [q.lng, q.lat]) });
  // One city, or cities close together: keep at least ~10° of map in view so there's context.
  const maxScale = Math.min(rect.w, rect.h) / ((10 * Math.PI) / 180);
  if (p.scale() > maxScale) {
    const [cx, cy] = p([points.reduce((s, q) => s + q.lng, 0) / points.length, points.reduce((s, q) => s + q.lat, 0) / points.length]) ?? [0, 0];
    const k = maxScale / p.scale();
    const [tx, ty] = p.translate();
    const ox = rect.x + rect.w / 2;
    const oy = rect.y + rect.h / 2;
    p.scale(maxScale).translate([ox + (tx - cx) * k, oy + (ty - cy) * k]);
  }
  return p.clipExtent(clip);
}

function circularMean(lngs: number[]) {
  const r = Math.PI / 180;
  const x = lngs.reduce((s, l) => s + Math.cos(l * r), 0);
  const y = lngs.reduce((s, l) => s + Math.sin(l * r), 0);
  return Math.atan2(y, x) / r;
}

/** Where things go on a poster of size W × H. Everything is in the poster's own units (1x size). */
export type PosterPlan = {
  W: number;
  H: number;
  u: number;
  /** The map's rectangle and corner radius; the video draws its live map here. */
  map: Rect & { r: number };
  /** Template-specific boxes, filled in by the SVG. */
  boxes: Record<string, Rect>;
  /** Which details fit (and have data). */
  has: { dates: boolean; cityList: boolean; tripStats: boolean; worldStats: boolean; photos: boolean; legend: boolean };
  /** Stays listed (the rest are summed up as "+N more"). */
  stays: number;
  /** Legs listed on the boarding pass. */
  legRows: number;
  titleLines: string[];
  titleSize: number;
};

/** Splits text into lines of about `max` characters, on spaces. */
function wrap(text: string, max: number, maxLines: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/[\s,.;:]+$/, "")}…`;
  return kept;
}

/** Height of the boarding pass above its first leg row: header, title, codes and the info line (as drawn in poster.tsx). */
const boardingHead = (u: number, titleSize: number) => {
  const t = textSizes(u);
  return 40 * u + t.statLabel * 1.2 + titleSize * 0.95 + 190 * u + t.statLabel * 1.3 + t.list * 2.2 + 24 * u;
};

/** Leg rows that fit, keeping one row for "+N more legs" when they don't all fit. */
const legRowsFor = (room: number, legs: number) => (legs <= room ? legs : Math.max(0, room - 1));

/** Sizes of the poster's text, by role, in poster units. */
export function textSizes(u: number) {
  return { title: 88 * u, dates: 38 * u, statValue: 60 * u, statLabel: 24 * u, list: 32 * u, legend: 30 * u, credit: 22 * u };
}

export function posterPlan(template: PosterTemplate, W: number, H: number, data: PosterData, show: PosterShow): PosterPlan {
  const u = posterUnit(W, H);
  const t = textSizes(u);
  const m = Math.round(64 * u);
  const wide = W > H * 1.2;
  const tall = H > W * 1.2;
  const has = {
    dates: show.dates && Boolean(data.dates),
    cityList: show.cityList && data.stays.length > 0,
    tripStats: show.tripStats && Boolean(data.tripStats),
    worldStats: show.stats && data.worldStats.length > 0,
    photos: show.photos && data.photos.length > 0,
    legend: show.legend,
  };
  const boxes: Record<string, Rect> = {};
  const creditH = t.credit * 1.6;
  const legendH = has.legend ? t.legend * 1.9 : 0;
  const statsH = has.tripStats ? t.statValue * 1.05 + t.statLabel * 1.6 : 0;
  const worldH = has.worldStats ? t.list * 1.5 : 0;

  if (template === "minimal") {
    const colW = wide ? W * 0.38 : W - 2 * m;
    const titleSize = t.title * (wide ? 0.95 : tall ? 1.05 : 0.92);
    const titleLines = wrap(data.title, Math.max(8, Math.floor(colW / (titleSize * 0.52))), 2);
    const titleH = titleLines.length * titleSize * 1.04;
    const datesH = has.dates ? t.dates * 1.5 : 0;
    if (wide) {
      const x = W - colW - m;
      let y = m;
      boxes.title = { x, y, w: colW, h: titleH };
      y += titleH + (has.dates ? t.dates * 0.4 : 0);
      boxes.dates = { x, y, w: colW, h: datesH };
      y += datesH + 24 * u;
      boxes.tripStats = { x, y, w: colW, h: statsH };
      y += statsH + (statsH ? 20 * u : 0);
      boxes.worldStats = { x, y, w: colW, h: worldH };
      y += worldH;
      const bottom = H - m - creditH - legendH;
      const photosH = has.photos ? Math.min(colW / Math.min(4, data.photos.length) , (bottom - y) * 0.45) : 0;
      const listRoom = bottom - y - (photosH ? photosH + 24 * u : 0) - 16 * u;
      const rows = has.cityList ? Math.max(0, Math.floor(listRoom / (t.list * 1.35))) : 0;
      const stays = Math.min(data.stays.length, rows * 2);
      boxes.cityList = { x, y: y + 16 * u, w: colW, h: Math.ceil(stays / 2) * t.list * 1.35 };
      boxes.photos = { x, y: bottom - photosH - 12 * u, w: colW, h: photosH };
      boxes.legend = { x, y: H - m - creditH - legendH, w: colW, h: legendH };
      boxes.credit = { x, y: H - m - creditH, w: colW, h: creditH };
      return { W, H, u, map: { x: 0, y: 0, w: x - m * 0.75, h: H, r: 0 }, boxes, has: { ...has, cityList: stays > 0 }, stays, legRows: 0, titleLines, titleSize };
    }
    let y = m;
    boxes.title = { x: m, y, w: colW, h: titleH };
    y += titleH;
    boxes.dates = { x: m, y: y + (has.dates ? t.dates * 0.3 : 0), w: colW, h: datesH };
    y += datesH + 24 * u;
    // From the bottom up: credit, legend, photos, city list, stats.
    let b = H - m - creditH;
    boxes.credit = { x: m, y: b, w: colW, h: creditH };
    b -= legendH;
    boxes.legend = { x: m, y: b, w: colW, h: legendH };
    const photosH = has.photos ? Math.round((colW - 3 * 14 * u) / 4) : 0;
    if (photosH) {
      b -= photosH + 20 * u;
      boxes.photos = { x: m, y: b, w: colW, h: photosH };
    }
    const cols = tall ? 2 : 3;
    const maxRows = tall ? 4 : 2;
    const rows = has.cityList ? Math.min(maxRows, Math.ceil(data.stays.length / cols)) : 0;
    const listH = rows * t.list * 1.35;
    if (rows) {
      b -= listH + 20 * u;
      boxes.cityList = { x: m, y: b, w: colW, h: listH };
    }
    if (worldH) {
      b -= worldH + 6 * u;
      boxes.worldStats = { x: m, y: b, w: colW, h: worldH };
    }
    if (statsH) {
      b -= statsH + 16 * u;
      boxes.tripStats = { x: m, y: b, w: colW, h: statsH };
    }
    const map = { x: m * 0.5, y, w: W - m, h: Math.max(H * 0.28, b - y - 20 * u), r: 18 * u };
    return { W, H, u, map, boxes, has: { ...has, cityList: rows > 0 }, stays: Math.min(data.stays.length, rows * cols), legRows: 0, titleLines, titleSize };
  }

  if (template === "postcard") {
    const titleSize = t.title * 1.35;
    const photo = has.photos;
    if (wide) {
      const half = W * 0.5;
      boxes.photo = photo ? { x: m, y: m, w: half - 1.5 * m, h: H - 2 * m } : { x: 0, y: 0, w: 0, h: 0 };
      const x = photo ? half : m;
      const colW = W - x - m;
      const titleLines = wrap(data.title, Math.max(8, Math.floor(colW / (titleSize * 0.42))), 2);
      const titleH = titleLines.length * titleSize * 0.95;
      const stampW = 150 * u;
      boxes.stamp = { x: W - m - stampW, y: m, w: stampW, h: stampW * 1.2 };
      boxes.title = { x, y: m + stampW * 0.25, w: colW - stampW - 20 * u, h: titleH };
      let y = Math.max(m + titleH + stampW * 0.25, m + stampW * 1.2) + 18 * u;
      boxes.dates = { x, y, w: colW, h: has.dates ? t.dates * 1.4 : 0 };
      y += has.dates ? t.dates * 1.4 : 0;
      let b = H - m - creditH;
      boxes.credit = { x, y: b, w: colW, h: creditH };
      b -= legendH;
      boxes.legend = { x, y: b, w: colW, h: legendH };
      const listH = has.cityList ? t.list * 1.2 * 1.4 : 0;
      if (listH) {
        b -= listH + 10 * u;
        boxes.cityList = { x, y: b, w: colW, h: listH };
      }
      if (statsH) {
        b -= t.list * 1.5;
        boxes.tripStats = { x, y: b, w: colW, h: t.list * 1.5 };
      }
      const map = { x, y: y + 12 * u, w: colW, h: Math.max(H * 0.3, b - y - 30 * u), r: 14 * u };
      return { W, H, u, map, boxes, has, stays: has.cityList ? Math.min(data.stays.length, 8) : 0, legRows: 0, titleLines, titleSize };
    }
    const colW = W - 2 * m;
    const photoH = photo ? Math.round(H * (tall ? 0.38 : 0.36)) : 0;
    boxes.photo = { x: m, y: m, w: colW, h: photoH };
    const stampW = 150 * u;
    boxes.stamp = { x: W - m - stampW - 12 * u, y: m + (photo ? 18 * u : 0), w: stampW, h: stampW * 1.2 };
    const titleLines = wrap(data.title, Math.max(8, Math.floor((colW - (photo ? 0 : stampW)) / (titleSize * 0.42))), 2);
    const titleH = titleLines.length * titleSize * 0.95;
    // The title overlaps the photo's lower edge a little, like a caption written over it.
    let y = photo ? m + photoH - titleSize * 0.35 : m + stampW * 0.1;
    boxes.title = { x: m + 8 * u, y, w: colW - (photo ? 0 : stampW + 20 * u), h: titleH };
    y += titleH + 4 * u;
    if (!photo) y = Math.max(y, m + stampW * 1.25);
    boxes.dates = { x: m + 8 * u, y, w: colW, h: has.dates ? t.dates * 1.4 : 0 };
    y += (has.dates ? t.dates * 1.4 : 0) + 14 * u;
    let b = H - m - creditH;
    boxes.credit = { x: m, y: b, w: colW, h: creditH };
    b -= legendH;
    boxes.legend = { x: m, y: b, w: colW, h: legendH };
    const listLines = has.cityList ? (tall ? 2 : 1) : 0;
    const listH = listLines * t.list * 1.2 * 1.35;
    if (listH) {
      b -= listH + 10 * u;
      boxes.cityList = { x: m + 8 * u, y: b, w: colW, h: listH };
    }
    if (statsH) {
      b -= t.list * 1.5;
      boxes.tripStats = { x: m + 8 * u, y: b, w: colW, h: t.list * 1.5 };
    }
    const map = { x: m, y, w: colW, h: Math.max(H * 0.22, b - y - 22 * u), r: 14 * u };
    return { W, H, u, map, boxes, has, stays: has.cityList ? Math.min(data.stays.length, listLines * (tall ? 4 : 5)) : 0, legRows: 0, titleLines, titleSize };
  }

  // Boarding pass: the map is the background panel; the ticket sits on it.
  const titleSize = t.title * 0.62;
  const titleLines = wrap(data.title, 40, 1);
  const row = t.list * 1.55;
  if (wide) {
    const cardW = W * 0.5;
    const card = { x: W - cardW - m * 0.75, y: m * 0.75, w: cardW, h: H - 1.5 * m - creditH };
    boxes.card = card;
    boxes.credit = { x: m * 0.75, y: H - m * 0.75 - creditH * 0.8, w: W - 1.5 * m, h: creditH };
    const stubH = Math.round(card.h * 0.3);
    boxes.stub = { x: card.x, y: card.y + card.h - stubH, w: card.w, h: stubH };
    const head = boardingHead(u, titleSize);
    const rows = Math.max(0, Math.floor((card.h - stubH - head - 10 * u) / row));
    return { W, H, u, map: { x: 0, y: 0, w: card.x + 40 * u, h: H, r: 0 }, boxes, has, stays: 0, legRows: legRowsFor(rows, data.legs.length), titleLines, titleSize };
  }
  const mapH = Math.round(H * (tall ? 0.4 : 0.28));
  const card = { x: m * 0.6, y: mapH - 50 * u, w: W - 1.2 * m, h: H - mapH + 50 * u - m * 0.6 - creditH };
  boxes.card = card;
  boxes.credit = { x: m * 0.6, y: H - m * 0.6 - creditH * 0.8, w: W - 1.2 * m, h: creditH };
  const stubH = Math.round(card.h * (tall ? 0.26 : 0.25));
  boxes.stub = { x: card.x, y: card.y + card.h - stubH, w: card.w, h: stubH };
  const head = boardingHead(u, titleSize);
  const rows = Math.max(0, Math.floor((card.h - stubH - head - 10 * u) / row));
  return { W, H, u, map: { x: 0, y: 0, w: W, h: mapH + 10 * u, r: 0 }, boxes, has, stays: 0, legRows: legRowsFor(rows, data.legs.length), titleLines, titleSize };
}
