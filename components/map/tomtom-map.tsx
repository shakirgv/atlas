"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { pinBounds, toMapZoom } from "@/lib/map-pins";
import { PinLayer, useBaseMap, type MapLibreMap } from "./maplibre";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: string;
  /** Number shown inside the marker (day map). */
  number?: number;
  /** Emoji or short glyph shown inside the marker. */
  glyph?: string;
  /** A small icon marker (a transport icon halfway along a leg). */
  icon?: ReactNode;
  /** An icon in a pin filled with `color` (a place's category, a hotel). */
  badge?: ReactNode;
  /** Optional photo thumbnail marker (memories map). */
  image?: string | null;
  active?: boolean;
  /** Opens above the marker when it is clicked. */
  popup?: ReactNode;
};

export type MapProps = {
  markers: MapMarker[];
  polyline?: boolean;
  onMarkerClick?: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  center?: [number, number];
  /** Leaflet-style zoom level (OSM tile zoom); converted for MapLibre. */
  zoom?: number;
  className?: string;
  fitKey?: string;
  /** Pans to this marker and opens its label. A new `nonce` does it again for the same marker. */
  focus?: { id: string; nonce: number } | null;
  /** Nearby markers merge into one with a count. Clicking it zooms in until they split, then fans them out. */
  cluster?: boolean;
  /** Dashed lines outside the numbered route, such as the way in from home and the way back. */
  lines?: MapLine[];
  /** Basemap place labels with these names are hidden, so they don't sit under our own markers. */
  hideLabels?: string[];
  /** Hides the basemap's own points of interest (their icons and labels), so only our pins mark places. */
  hidePoi?: boolean;
  /** Adds a button that frames only these markers (the country), while the first view frames everything. */
  zoomTo?: { label: string; ids: string[] };
  /** The route along streets, [lng, lat] pairs, drawn solid instead of the straight dashed line through the markers. */
  path?: [number, number][] | null;
  /** Points to frame while there are no markers: one point centers on it, several are fitted (a city, or a country's cities). */
  frame?: { lat: number; lng: number }[];
};

export type MapLine = { id: string; from: [number, number]; to: [number, number] };

const ROUTE = "atlas-route";
const LEGS = "atlas-legs";
const PLACE_LAYER = /place|city|town|settlement|locality|village/i;

/** Lines for the legs to and from the country, dashed and thinner than the route itself. */
function drawLines(map: MapLibreMap, lines: MapLine[]) {
  const data: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: lines.map((l) => ({ type: "Feature", properties: { id: l.id }, geometry: { type: "LineString", coordinates: [[l.from[1], l.from[0]], [l.to[1], l.to[0]]] } })),
  };
  const src = map.getSource(LEGS) as { setData?: (d: GeoJSON.FeatureCollection) => void } | undefined;
  if (!lines.length) {
    if (map.getLayer(LEGS)) map.removeLayer(LEGS);
    if (src) map.removeSource(LEGS);
    return;
  }
  if (src?.setData) src.setData(data);
  else map.addSource(LEGS, { type: "geojson", data });
  if (!map.getLayer(LEGS)) {
    map.addLayer({ id: LEGS, type: "line", source: LEGS, layout: { "line-cap": "round" }, paint: { "line-color": "#4B7BA8", "line-width": 2, "line-opacity": 0.8, "line-dasharray": [1.5, 2.5] } });
  }
}

const poiVisibility = new WeakMap<MapLibreMap, Map<string, unknown>>();
const POI_LAYER = /poi/i;

/** Hides every basemap POI symbol layer, or puts them back as the style had them. */
function setBasemapPoi(map: MapLibreMap, hidden: boolean) {
  let saved = poiVisibility.get(map);
  if (!saved) poiVisibility.set(map, (saved = new Map()));
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== "symbol" || !POI_LAYER.test(layer.id)) continue;
    if (!saved.has(layer.id)) saved.set(layer.id, map.getLayoutProperty(layer.id, "visibility") ?? "visible");
    try {
      map.setLayoutProperty(layer.id, "visibility", (hidden ? "none" : saved.get(layer.id)) as never);
    } catch {
      // A layer that can't be switched keeps showing.
    }
  }
}

const originalFields = new WeakMap<MapLibreMap, Map<string, unknown>>();

/** Blanks the basemap's place labels that carry one of these names; an empty list puts them all back. */
function hidePlaceLabels(map: MapLibreMap, names: string[]) {
  let saved = originalFields.get(map);
  if (!saved) originalFields.set(map, (saved = new Map()));
  const list = ["literal", names];
  const named = (field: string) => ["in", ["coalesce", ["get", field], ""], list];
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== "symbol" || !PLACE_LAYER.test(layer.id)) continue;
    if (!saved.has(layer.id)) saved.set(layer.id, map.getLayoutProperty(layer.id, "text-field"));
    const original = saved.get(layer.id);
    if (original === undefined) continue;
    try {
      map.setLayoutProperty(layer.id, "text-field", (names.length ? ["case", ["any", named("name"), named("name_en")], "", original] : original) as never);
    } catch {
      // A layer whose label can't be wrapped keeps its own.
    }
  }
}

function PinFace({ m }: { m: MapMarker }) {
  const color = m.color ?? "var(--accent)";
  if (m.icon) {
    return <span className="grid size-7 place-items-center rounded-full border-2 border-white bg-surface text-[#4B7BA8] shadow-[0_2px_8px_rgb(0_0_0/.25)] [&_svg]:size-3.5">{m.icon}</span>;
  }
  if (m.badge) {
    const size = m.active ? 36 : 32;
    return (
      <span
        className="grid place-items-center rounded-full border-2 border-white text-white [&_svg]:size-4"
        style={{ width: size, height: size, background: color, boxShadow: m.active ? "0 0 0 3px var(--accent),0 4px 14px rgb(0 0 0/.35)" : "0 3px 10px rgb(0 0 0/.28)" }}
      >
        {m.badge}
      </span>
    );
  }
  if (m.image) {
    return (
      <span className="block size-11 overflow-hidden rounded-[12px] border-2 border-white shadow-[0_4px_12px_rgb(0_0_0/.3)]" style={{ background: color }}>
        <img src={m.image} alt="" className="size-full object-cover" draggable={false} />
      </span>
    );
  }
  const size = m.active ? 34 : 28;
  return (
    <span
      className="num grid place-items-center rounded-full border-2 border-white text-[12px] font-semibold leading-none text-white"
      style={{ width: size, height: size, background: color, boxShadow: m.active ? "0 0 0 3px var(--accent),0 4px 14px rgb(0 0 0/.35)" : "0 3px 10px rgb(0 0 0/.28)" }}
    >
      {m.number !== undefined ? m.number : (m.glyph ?? "")}
    </span>
  );
}

function ClusterFace({ count }: { count: number }) {
  const size = count >= 100 ? 48 : count >= 10 ? 42 : 36;
  return (
    <span data-testid="map-cluster" className="num grid place-items-center rounded-full border-[3px] border-white bg-ink text-[13px] font-bold leading-none text-bg shadow-[0_4px_14px_rgb(0_0_0/.32)]" style={{ width: size, height: size }}>
      {count}
    </span>
  );
}

/** The itinerary's dashed line between stops, drawn under the markers. Added again whenever the style is replaced. */
function drawRoute(map: MapLibreMap, markers: MapMarker[], on: boolean, path?: [number, number][] | null) {
  // Icon markers (home, a leg's transport) are not stops of the route.
  markers = markers.filter((m) => !m.icon);
  const real = Boolean(path && path.length > 1);
  const coordinates = real ? path! : markers.map((m) => [m.lng, m.lat]);
  const data: GeoJSON.Feature<GeoJSON.LineString> = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } };
  const src = map.getSource(ROUTE) as { setData?: (d: GeoJSON.Feature) => void } | undefined;
  if (map.getLayer(ROUTE) && Boolean(map.getLayer(ROUTE)?.metadata) !== real) map.removeLayer(ROUTE);
  if (!on || coordinates.length < 2) {
    if (map.getLayer(ROUTE)) map.removeLayer(ROUTE);
    if (src) map.removeSource(ROUTE);
    return;
  }
  if (src?.setData) src.setData(data);
  else map.addSource(ROUTE, { type: "geojson", data });
  if (!map.getLayer(ROUTE)) {
    map.addLayer({
      id: ROUTE,
      type: "line",
      source: ROUTE,
      metadata: real ? { path: true } : undefined,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: real ? { "line-color": "#E8532F", "line-width": 4, "line-opacity": 0.8 } : { "line-color": "#E8532F", "line-width": 3, "line-opacity": 0.85, "line-dasharray": [2, 2.7] },
    });
  }
}

/** MapLibre on TomTom's vector map, light or dark with the app. Load via next/dynamic with ssr:false. */
export default function TomTomMap({ markers, polyline, onMarkerClick, onMapClick, center, zoom = 12, className, fitKey, focus, cluster, lines = [], hideLabels = [], hidePoi = false, zoomTo, frame, path = null }: MapProps) {
  const [initial] = useState(() => ({
    center: center ?? (markers[0] ? ([markers[0].lat, markers[0].lng] as [number, number]) : ([20, 10] as [number, number])),
    zoom: toMapZoom(markers.length || center ? zoom : 2),
  }));
  // A focused marker keeps its label open until the map is clicked.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const tip = focus && focus.nonce !== dismissed ? focus.id : null;
  const route = useRef({ markers, polyline: Boolean(polyline), lines, hideLabels, hidePoi, path });
  const focusNonce = useRef<number | null>(null);
  useEffect(() => {
    route.current = { markers, polyline: Boolean(polyline), lines, hideLabels, hidePoi, path };
    focusNonce.current = focus?.nonce ?? null;
  });
  const { container, map } = useBaseMap({
    center: initial.center,
    zoom: initial.zoom,
    onClick: (lat, lng) => {
      setDismissed(focusNonce.current);
      onMapClick?.(lat, lng);
    },
    onStyle: (m) => {
      // A new style has its own layers: forget the labels saved from the old one.
      originalFields.delete(m);
      poiVisibility.delete(m);
      drawRoute(m, route.current.markers, route.current.polyline, route.current.path);
      drawLines(m, route.current.lines);
      hidePlaceLabels(m, route.current.hideLabels);
      setBasemapPoi(m, route.current.hidePoi);
    },
  });

  const routeKey = (polyline ? markers.map((m) => `${m.lng},${m.lat}`).join("|") + (path ? `|p${path.length}:${path[0]?.join(",")}:${path.at(-1)?.join(",")}` : "") : "") + JSON.stringify(lines) + hideLabels.join("|") + (hidePoi ? "|poi" : "");
  useEffect(() => {
    if (!map) return;
    const run = () => {
      drawRoute(map, route.current.markers, route.current.polyline, route.current.path);
      drawLines(map, route.current.lines);
      hidePlaceLabels(map, route.current.hideLabels);
      setBasemapPoi(map, route.current.hidePoi);
    };
    if (map.isStyleLoaded()) run();
    else map.once("style.load", run);
  }, [map, routeKey]);

  // Frame all markers whenever the set changes (or fitKey says so); jump the first time, glide after.
  const key = fitKey ?? markers.map((m) => `${m.id}:${m.lat.toFixed(4)},${m.lng.toFixed(4)}`).join("|");
  const framed = useRef(false);
  useEffect(() => {
    if (!map || !markers.length) return;
    const animate = framed.current;
    framed.current = true;
    if (markers.length === 1) {
      map.easeTo({ center: [markers[0]!.lng, markers[0]!.lat], zoom: Math.max(map.getZoom(), toMapZoom(13)), animate });
    } else {
      map.fitBounds(pinBounds(markers)!, { padding: 36, maxZoom: toMapZoom(15), animate });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);

  // Nothing pinned yet: follow the points to frame (the chosen city, or the country's cities).
  const frameKey = markers.length ? "" : (frame ?? []).map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join("|");
  useEffect(() => {
    if (!map || !frameKey || !frame?.length) return;
    if (frame.length === 1) map.easeTo({ center: [frame[0]!.lng, frame[0]!.lat], zoom: toMapZoom(12) });
    else map.fitBounds(pinBounds(frame)!, { padding: 36, maxZoom: toMapZoom(8) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, map]);

  // After the framing above, so a marker focused as its day opens isn't zoomed back out.
  useEffect(() => {
    const m = focus && markers.find((x) => x.id === focus.id);
    if (!map || !m) return;
    map.easeTo({ center: [m.lng, m.lat], zoom: Math.max(map.getZoom(), toMapZoom(15)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.id, focus?.nonce, map]);

  const zoomToMarkers = () => {
    const own = markers.filter((m) => zoomTo?.ids.includes(m.id));
    if (!map || !own.length) return;
    if (own.length === 1) map.easeTo({ center: [own[0]!.lng, own[0]!.lat], zoom: toMapZoom(11) });
    else map.fitBounds(pinBounds(own)!, { padding: 48, maxZoom: toMapZoom(13) });
  };

  return (
    <div ref={container} className={className} style={{ height: "100%", width: "100%" }}>
      {zoomTo && zoomTo.ids.length > 0 && (
        <button type="button" onClick={zoomToMarkers} className="absolute right-2 top-2 z-10 inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-xs font-medium shadow-md ring-1 ring-border hover:bg-surface-2">
          {zoomTo.label}
        </button>
      )}
      {map && (
        <PinLayer
          map={map}
          pins={markers}
          renderPin={(m) => <PinFace m={m} />}
          pinLabel={(m) => m.label}
          // A photo pin can share its spot with a place, so the smaller marker stays on top and both can be clicked.
          pinZ={(m) => (m.image ? 0 : m.active ? 2000 : 1000)}
          onPinClick={(m) => onMarkerClick?.(m.id)}
          popupFor={(m) => m.popup}
          openTip={tip}
          cluster={cluster ? { radius: 48, renderCluster: (n) => <ClusterFace count={n} />, onClick: "zoom" } : undefined}
        />
      )}
    </div>
  );
}
