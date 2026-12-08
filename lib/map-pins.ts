/**
 * Pure helpers for the MapLibre + TomTom maps: style URLs, zoom levels, clustering and spiderfying.
 * Nothing here touches the DOM, so it runs in tests.
 */
import Supercluster from "supercluster";

export type MapTheme = "light" | "dark";

/**
 * TomTom vector style (Map Display + Maps Assets APIs). The style's own tile, glyph and sprite URLs carry the key.
 * The map key is a browser key, whitelisted to Atlas's domains. Orbis styles need another product on the key.
 */
export function tomtomStyleUrl(theme: MapTheme, key: string): string {
  const t = theme === "dark" ? "dark" : "light";
  return `https://api.tomtom.com/style/1/style/22.2.1-*?map=2/basic_street-${t}&poi=2/poi_${t}&key=${encodeURIComponent(key)}`;
}

/** The language map labels are shown in (see withLabelLanguage). Without it TomTom's tiles name places in their local script. */
export const MAP_LANGUAGE = "en-GB";

/**
 * A TomTom tile (or TileJSON) URL that asks for labels in `lang`: replaces any `language` already there
 * (TomTom's default is NGT, the local name). Other URLs come back unchanged.
 */
export function withMapLanguage(url: string, lang = MAP_LANGUAGE): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (!/(^|\.)api\.tomtom\.com$/.test(u.hostname) || !u.pathname.includes("/tile/")) return url;
  if (u.searchParams.get("language") === lang) return url;
  u.searchParams.set("language", lang);
  return u.toString();
}

/**
 * TomTom's map/2 vector tiles ignore the `language` parameter: every label's local name is in `name`, with each
 * translation beside it (`name_en-GB`, `name_de-DE`, …). This rewrites a style's label text to read the
 * translation in `lang`, falling back to the local name where a place has none.
 */
export function withLabelLanguage<T extends { layers?: unknown[] }>(style: T, lang = MAP_LANGUAGE): T {
  const named = ["coalesce", ["get", `name_${lang}`], ["get", "name"]];
  // A "{field}" template becomes an expression; only {name} changes what it reads.
  const fromTemplate = (text: string): unknown => {
    const parts = text.split(/(\{[^}]+\})/).filter(Boolean).map((part) => {
      const m = /^\{([^}]+)\}$/.exec(part);
      if (!m) return part;
      return m[1] === "name" ? named : ["to-string", ["coalesce", ["get", m[1]], ""]];
    });
    return parts.length === 1 && typeof parts[0] !== "string" ? parts[0] : ["concat", ...parts];
  };
  const swap = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.length === 2 && v[0] === "get" && v[1] === "name" ? named : v.map(swap);
    return v;
  };
  const layers = style.layers?.map((layer) => {
    const l = layer as { layout?: Record<string, unknown> };
    const field = l.layout?.["text-field"];
    if (field === undefined || !/"name"|\{name\}/.test(JSON.stringify(field))) return layer;
    return { ...l, layout: { ...l.layout, "text-field": typeof field === "string" ? fromTemplate(field) : swap(field) } };
  });
  return { ...style, layers };
}

/** TomTom Copyright API caption for the map ("©TomTom"), required on the map by TomTom's terms. */
export const tomtomCaptionUrl = (key: string) => `https://api.tomtom.com/map/2/copyrights/caption.json?key=${encodeURIComponent(key)}`;

/**
 * Callers speak in Leaflet zoom levels (256px tiles); MapLibre counts 512px tiles, one level lower for the same view.
 */
export const toMapZoom = (leafletZoom: number) => Math.max(0, leafletZoom - 1);

/** The closest MapLibre zoom the maps allow (Leaflet's 19). */
export const MAX_MAP_ZOOM = toMapZoom(19);

export type Pin = { id: string; lat: number; lng: number };

export type ClusterItem =
  | { kind: "point"; id: string; lat: number; lng: number }
  | { kind: "cluster"; clusterId: number; count: number; lat: number; lng: number; ids: string[]; expansionZoom: number };

/** A supercluster index over the pins. Clusters form up to the closest zoom, so pins on one spot stay together there. */
export function clusterIndex(pins: Pin[], radius: number) {
  const index = new Supercluster<{ id: string }>({ radius, maxZoom: MAX_MAP_ZOOM, minZoom: 0 });
  index.load(pins.map((p) => ({ type: "Feature", properties: { id: p.id }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })));
  return index;
}

/** Points and clusters at one zoom. A cluster whose expansion zoom is past MAX_MAP_ZOOM can only be spiderfied. */
export function clusterItems(index: Supercluster<{ id: string }>, zoom: number): ClusterItem[] {
  const z = Math.max(0, Math.min(MAX_MAP_ZOOM, Math.floor(zoom)));
  return index.getClusters([-180, -85, 180, 85], z).map((f) => {
    const [lng, lat] = f.geometry.coordinates as [number, number];
    const p = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; id?: string };
    if (!p.cluster) return { kind: "point", id: p.id!, lat, lng };
    const clusterId = p.cluster_id!;
    return {
      kind: "cluster",
      clusterId,
      count: p.point_count!,
      lat,
      lng,
      ids: index.getLeaves(clusterId, Infinity).map((l) => l.properties.id),
      expansionZoom: index.getClusterExpansionZoom(clusterId),
    };
  });
}

/** True when zooming in can't split the cluster any further. */
export const mustSpiderfy = (item: Extract<ClusterItem, { kind: "cluster" }>) => item.expansionZoom > MAX_MAP_ZOOM;

/**
 * Pixel offsets that fan `n` markers out around their shared spot: a circle for a few, a spiral for many,
 * like Leaflet.markercluster's spiderfy.
 */
export function spiderOffsets(n: number, size = 44): [number, number][] {
  if (n <= 0) return [];
  if (n <= 9) {
    const r = Math.max(size, (n * (size + 6)) / (2 * Math.PI));
    return Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))];
    });
  }
  // Leaflet.markercluster's spiral, scaled from its 28px foot separation to these markers.
  const sep = size + 6;
  const out: [number, number][] = [];
  let angle = 0;
  let leg = size * 0.9;
  for (let i = 0; i < n; i++) {
    angle += sep / leg + i * 0.0005;
    out.push([Math.round(leg * Math.cos(angle)), Math.round(leg * Math.sin(angle))]);
    leg += (sep * 1.12) / angle;
  }
  return out;
}

/** Bounds of the pins as MapLibre's [[west, south], [east, north]]. */
export function pinBounds(pins: { lat: number; lng: number }[]): [[number, number], [number, number]] | null {
  if (!pins.length) return null;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pins) {
    w = Math.min(w, p.lng);
    e = Math.max(e, p.lng);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [
    [w, s],
    [e, n],
  ];
}

/** `hsl(0,0,95%)` → `hsl(0,0%,95%)`: TomTom's styles carry a few colours MapLibre's validator rejects. */
export function repairColor(s: string): string {
  return s.replace(/(hsla?\(\s*-?[\d.]+(?:deg)?\s*,\s*)([\d.]+)(%?)(\s*,\s*)([\d.]+)(%?)/gi, (_m, head, sat, _p1, mid, light) => `${head}${sat}%${mid}${light}%`);
}

/** Deep copy of a style value (layers, paint expressions…) with every hsl() colour repaired. */
export function repairStyleColors<T>(value: T): T {
  if (typeof value === "string") return (/hsla?\(/i.test(value) ? repairColor(value) : value) as T;
  if (Array.isArray(value)) return value.map((v) => repairStyleColors(v)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, repairStyleColors(v)])) as T;
  return value;
}
