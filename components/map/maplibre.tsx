"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import { AttributionControl, getVersion, Map as MapLibreMap, Marker, NavigationControl, Popup, setWorkerUrl, type MapMouseEvent, type StyleSpecification } from "maplibre-gl";
import { clusterIndex, clusterItems, MAX_MAP_ZOOM, mustSpiderfy, repairStyleColors, spiderOffsets, tomtomCaptionUrl, tomtomStyleUrl, withLabelLanguage, withMapLanguage, type ClusterItem, type MapTheme, type Pin } from "@/lib/map-pins";

export type { MapLibreMap };

const MAP_KEY = process.env.NEXT_PUBLIC_TOMTOM_MAP_KEY;

// MapLibre finds its worker next to its own module, which the bundler moves; scripts/copy-maplibre-worker.mjs serves it here.
let workerSet = false;
export function ensureWorker() {
  if (workerSet) return;
  setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${getVersion()}`);
  workerSet = true;
}

/** Without a map key there are no tiles: a plain ocean-coloured background keeps the pins usable. */
const BLANK_STYLE: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#dfe7ea" } }] };

export const styleFor = (theme: MapTheme) => (MAP_KEY ? tomtomStyleUrl(theme, MAP_KEY) : BLANK_STYLE);

/** Every TomTom tile is asked for in English, on the flat map and the globe alike. */
export const transformRequest = (url: string) => ({ url: withMapLanguage(url) });

/** Whole-style swaps (no diffing between TomTom's light and dark), with the colours MapLibre would reject repaired. */
export const STYLE_OPTIONS = { diff: false, transformStyle: (_prev: StyleSpecification | undefined, next: StyleSpecification) => withLabelLanguage(repairStyleColors(next)) };

const FALLBACK_CAPTION = "©TomTom";
let caption: Promise<string> | null = null;
/** TomTom's terms ask for the Copyright API's caption on the map; fetched once per page, "©TomTom" if it fails. */
export function tomtomCaption(): Promise<string> {
  if (!MAP_KEY) return Promise.resolve(FALLBACK_CAPTION);
  caption ??= fetch(tomtomCaptionUrl(MAP_KEY))
    .then((r): Promise<{ copyrightsCaption?: string }> | object => (r.ok ? r.json() : {}))
    .then((j) => (j as { copyrightsCaption?: string }).copyrightsCaption?.trim() || FALLBACK_CAPTION)
    .catch(() => FALLBACK_CAPTION);
  return caption;
}
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Clicks on a marker or popup belong to it, not to the map underneath. */
export const isOnOverlay = (e: MapMouseEvent) => Boolean((e.originalEvent.target as Element | null)?.closest?.(".maplibregl-marker, .maplibregl-popup"));

/**
 * A MapLibre map on TomTom's vector style, light or dark with the app theme.
 * `onStyle` runs again after a theme switch replaces the style, so layers can be added back.
 */
export function useBaseMap(opts: { center: [number, number]; zoom: number; onClick?: (lat: number, lng: number) => void; onStyle?: (map: MapLibreMap) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const { resolvedTheme } = useTheme();
  const theme: MapTheme = resolvedTheme === "dark" ? "dark" : "light";
  const latest = useRef(opts);
  useLayoutEffect(() => {
    latest.current = opts;
  });
  const shownTheme = useRef(theme);

  useEffect(() => {
    if (!container.current) return;
    ensureWorker();
    if (!MAP_KEY) console.warn("[map] NEXT_PUBLIC_TOMTOM_MAP_KEY is not set; the map shows no tiles.");
    const { center, zoom } = latest.current;
    const m = new MapLibreMap({
      container: container.current,
      center: [center[1], center[0]],
      zoom,
      maxZoom: MAX_MAP_ZOOM,
      // Added below once TomTom's caption is in.
      attributionControl: false,
      // Keeps the drawn frame, so printing a page with a map shows the map instead of a blank box.
      canvasContextAttributes: { preserveDrawingBuffer: true },
      transformRequest,
      dragRotate: false,
      pitchWithRotate: false,
    });
    // Set here rather than in the options, so TomTom's style goes through the colour repair.
    m.setStyle(styleFor(shownTheme.current), STYLE_OPTIONS);
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), "top-left");
    let removed = false;
    void tomtomCaption().then((text) => {
      if (removed) return;
      m.addControl(new AttributionControl({ compact: false, customAttribution: `<a href="https://www.tomtom.com/" target="_blank" rel="noopener">${escapeHtml(text)}</a>` }), "bottom-right");
    });
    m.on("click", (e) => {
      if (isOnOverlay(e)) return;
      latest.current.onClick?.(e.lngLat.lat, e.lngLat.lng);
    });
    m.on("style.load", () => latest.current.onStyle?.(m));
    setMap(m);
    return () => {
      removed = true;
      setMap(null);
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (!map || shownTheme.current === theme) return;
    shownTheme.current = theme;
    map.setStyle(styleFor(theme), STYLE_OPTIONS);
  }, [map, theme]);

  return { container, map };
}

/** One element per marker key, kept while the marker is on the map so React can portal into it. */
class ElementPool {
  els = new Map<string, HTMLDivElement>();
  get(key: string) {
    let el = this.els.get(key);
    if (!el) {
      el = document.createElement("div");
      el.className = "atlas-pin";
      this.els.set(key, el);
    }
    return el;
  }
}

type Rendered = { key: string; lat: number; lng: number; offset?: [number, number]; z: number; node: ReactNode };

export type PinLayerProps<P extends Pin> = {
  map: MapLibreMap;
  pins: P[];
  /** The marker for one pin; `tip` is its tooltip text, shown on hover and focus. */
  renderPin: (pin: P) => ReactNode;
  pinLabel: (pin: P) => string;
  /** Stacking order: higher stays on top where markers overlap. */
  pinZ?: (pin: P) => number;
  onPinClick?: (pin: P) => void;
  popupFor?: (pin: P) => ReactNode | undefined;
  /** Tooltip held open on this pin (a focused marker). */
  openTip?: string | null;
  cluster?: {
    radius: number;
    renderCluster: (count: number) => ReactNode;
    /** What a cluster holds, for screen readers: "12 places". */
    label?: (count: number) => string;
    /** "zoom" zooms into the cluster and spiderfies pins that can't split; a function receives the cluster's pin ids instead. */
    onClick: "zoom" | ((ids: string[]) => void);
  };
};

/** HTML markers on a MapLibre map, optionally clustered, with tooltips, popups and keyboard access. */
export function PinLayer<P extends Pin>({ map, pins, renderPin, pinLabel, pinZ, onPinClick, popupFor, openTip, cluster }: PinLayerProps<P>) {
  const t = useTranslations();
  const [pool] = useState(() => new ElementPool());
  const markers = useRef(new Map<string, Marker>());
  const [zoom, setZoom] = useState(() => map.getZoom());
  const [spider, setSpider] = useState<{ clusterId: number; lat: number; lng: number; ids: string[] } | null>(null);
  const [popupId, setPopupId] = useState<string | null>(null);
  const [popupEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const byId = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);
  const radius = cluster?.radius;
  const index = useMemo(() => (radius ? clusterIndex(pins, radius) : null), [pins, radius]);

  useEffect(() => {
    const onZoom = () => {
      setZoom(map.getZoom());
      setSpider(null);
    };
    const onClick = (e: MapMouseEvent) => {
      if (!isOnOverlay(e)) setSpider(null);
    };
    map.on("zoomend", onZoom);
    map.on("click", onClick);
    return () => {
      map.off("zoomend", onZoom);
      map.off("click", onClick);
    };
  }, [map]);

  const items: ClusterItem[] = useMemo(
    () => (index ? clusterItems(index, zoom) : pins.map((p) => ({ kind: "point" as const, id: p.id, lat: p.lat, lng: p.lng }))),
    [index, zoom, pins],
  );

  const pinButton = (p: P, offset?: [number, number]): Rendered => {
    const label = pinLabel(p);
    const showTip = popupId !== p.id;
    return {
      key: `p:${p.id}`,
      lat: p.lat,
      lng: p.lng,
      offset,
      z: (pinZ?.(p) ?? 1000) + (openTip === p.id ? 5000 : 0),
      node: (
        <button
          type="button"
          className="atlas-pin-btn"
          aria-label={label || t("map.markerLabel")}
          onClick={() => {
            onPinClick?.(p);
            if (popupFor?.(p)) setPopupId(p.id);
          }}
        >
          {renderPin(p)}
          {label && showTip && (
            <span role="tooltip" className="atlas-tip" data-open={openTip === p.id ? "" : undefined}>
              {label}
            </span>
          )}
        </button>
      ),
    };
  };

  const rendered: Rendered[] = items.flatMap((it): Rendered[] => {
    if (it.kind === "point") {
      const p = byId.get(it.id);
      return p ? [pinButton(p)] : [];
    }
    if (spider?.clusterId === it.clusterId) {
      const offsets = spiderOffsets(spider.ids.length);
      return spider.ids.flatMap((id, i) => {
        const p = byId.get(id);
        return p ? [{ ...pinButton(p, offsets[i]), lat: it.lat, lng: it.lng, z: 4000 }] : [];
      });
    }
    return [
      {
        key: `c:${it.clusterId}`,
        lat: it.lat,
        lng: it.lng,
        z: 3000,
        node: (
          <button
            type="button"
            className="atlas-pin-btn"
            aria-label={`${cluster!.label?.(it.count) ?? tr("units.places", { count: it.count })}. ${cluster!.onClick === "zoom" && !mustSpiderfy(it) ? tr("map.zoomIn") : tr("map.showThem")}`}
            onClick={() => {
              const action = cluster!.onClick;
              if (action !== "zoom") return action(it.ids);
              if (mustSpiderfy(it)) setSpider({ clusterId: it.clusterId, lat: it.lat, lng: it.lng, ids: it.ids });
              else map.easeTo({ center: [it.lng, it.lat], zoom: Math.min(it.expansionZoom, MAX_MAP_ZOOM) });
            }}
          >
            {cluster!.renderCluster(it.count)}
          </button>
        ),
      },
    ];
  });

  // Put each rendered item on the map, move the ones that stay, and take away the rest.
  useLayoutEffect(() => {
    const keep = new Set<string>();
    for (const r of rendered) {
      keep.add(r.key);
      const el = pool.get(r.key);
      el.style.zIndex = String(r.z);
      let mk = markers.current.get(r.key);
      if (!mk) {
        mk = new Marker({ element: el, anchor: "center", offset: r.offset ?? [0, 0] }).setLngLat([r.lng, r.lat]).addTo(map);
        markers.current.set(r.key, mk);
      } else {
        mk.setLngLat([r.lng, r.lat]).setOffset(r.offset ?? [0, 0]);
      }
    }
    for (const [key, mk] of markers.current) {
      if (keep.has(key)) continue;
      mk.remove();
      markers.current.delete(key);
      pool.els.delete(key);
    }
  });

  useEffect(() => {
    const all = markers.current;
    return () => {
      for (const mk of all.values()) mk.remove();
      all.clear();
    };
  }, [map]);

  // One popup at a time, at its pin.
  const popupPin = popupId ? byId.get(popupId) : undefined;
  const popupNode = popupPin ? popupFor?.(popupPin) : undefined;
  const hasPopup = Boolean(popupNode);
  // Keyed on the pin's id and spot, not its object, so a parent re-render doesn't close the popup.
  const [pLat, pLng] = [popupPin?.lat, popupPin?.lng];
  useEffect(() => {
    if (!popupId || !hasPopup || !popupEl || pLat == null || pLng == null) return;
    const popup = new Popup({ offset: 18, maxWidth: "280px", className: "atlas-popup", focusAfterOpen: true }).setLngLat([pLng, pLat]).setDOMContent(popupEl).addTo(map);
    const onClose = () => setPopupId((id) => (id === popupId ? null : id));
    popup.on("close", onClose);
    return () => {
      popup.off("close", onClose);
      popup.remove();
    };
  }, [map, popupId, hasPopup, popupEl, pLat, pLng]);

  return (
    <>
      {rendered.map((r) => createPortal(r.node, pool.get(r.key), r.key))}
      {popupEl && popupNode ? createPortal(popupNode, popupEl) : null}
    </>
  );
}
