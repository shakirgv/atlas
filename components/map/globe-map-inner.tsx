"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import type { ErrorEvent as MapErrorEvent, ExpressionSpecification, GeoJSONSource, MapLayerMouseEvent, StyleSpecification } from "maplibre-gl";
import type { GeometryCollection, Topology } from "topojson-specification";
import { Camera, Globe2, House, Map as FlatMap, Minus, Plus, RotateCcw } from "lucide-react";
import { getCountry } from "@/lib/countries";
import { fmtRange } from "@/lib/dates";
import { arcMidpoint } from "@/lib/geo";
import { countryCollection, countryColorPairs, dashInWidths, ROUTE_DASHES, routeCollection, type CountryCollection, type StatusColors } from "@/lib/globe-map";
import { pinBounds } from "@/lib/map-pins";
import { GEO_STATUS_META } from "@/lib/status";
import { transportMeta } from "@/lib/transport";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import { isOnOverlay, PinLayer, useBaseMap, type MapLibreMap } from "./maplibre";
import type { GlobeMapProps } from "./globe-map";
import type { RoutePoint } from "./world-map";

const FILL = "atlas-country-fill";
const EDGE = "atlas-country-edge";
const FOCUS = "atlas-country-focus";
/** From this zoom on, city dots and per-city photo badges show (about the old map's 2.5× zoom). */
const CITY_ZOOM = 3;
const LABEL_ZOOM = 4;
/** A leg shorter than this on screen hides its transport badge. */
const MIN_BADGE_PX = 34;
const HOME_VIEW = { center: [15, 25] as [number, number], zoom: 1.4 };

/** The app's colours, read from its CSS variables: MapLibre can't use `var(--…)`. */
function readColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    status: { visited: v("--visited", "#0e7c7b"), planned: v("--planned", "#f2a93b"), wishlist: v("--wishlist", "#7c8db5"), ongoing: v("--accent", "#e8532f") } satisfies StatusColors,
    accent: v("--accent", "#e8532f"),
    muted: v("--muted", "#61656e"),
    ink: v("--ink", "#15181e"),
    edge: v("--land-stroke", "#f5f2ec"),
    land: v("--land", "#e6e0d4"),
  };
}

const BARE = "atlas-bare";
/** If the base map's style can't load, the countries still show on a plain ocean. */
function bareStyle(): StyleSpecification {
  const ocean = getComputedStyle(document.documentElement).getPropertyValue("--ocean").trim() || "#efeae1";
  return { version: 8, name: BARE, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": ocean } }] };
}

/** The first label layer of the base style, so country colours go under the place names. */
const firstSymbolLayer = (map: MapLibreMap) => map.getStyle().layers?.find((l) => l.type === "symbol")?.id;

function addLayers(map: MapLibreMap) {
  const before = firstSymbolLayer(map);
  if (!map.getSource("atlas-countries")) map.addSource("atlas-countries", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  if (!map.getSource("atlas-routes")) map.addSource("atlas-routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: "fill", source: "atlas-countries", paint: { "fill-color": "rgba(0,0,0,0)", "fill-opacity": 0.72 } }, before);
  if (!map.getLayer(EDGE)) map.addLayer({ id: EDGE, type: "line", source: "atlas-countries", paint: { "line-color": "#fff", "line-width": 0.6, "line-opacity": 0.6 } }, before);
  if (!map.getLayer(FOCUS)) map.addLayer({ id: FOCUS, type: "line", source: "atlas-countries", filter: ["==", ["get", "code"], ""], paint: { "line-color": "#000", "line-width": 1.6 } }, before);
  for (const dash of ROUTE_DASHES) {
    const id = `atlas-route-${dash}`;
    if (map.getLayer(id)) continue;
    const pattern = dashInWidths(dash);
    map.addLayer({
      id,
      type: "line",
      source: "atlas-routes",
      filter: ["==", ["get", "dash"], dash],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#e8532f", "line-width": ["get", "width"], "line-opacity": ["case", ["get", "set"], 0.9, 0.7], ...(pattern ? { "line-dasharray": pattern } : {}) },
    });
  }
}

type Stop = RoutePoint & { n: number };

export default function GlobeMapInner({ states, routes = [], cities = [], photoBadges, layers, onCountryClick, highlight, className, controlsClassName, fitRoute = true }: GlobeMapProps) {
  const reduce = useReducedMotion();
  const { resolvedTheme } = useTheme();
  const [styleVersion, setStyleVersion] = useState(0);
  const [bare, setBare] = useState(false);
  const [globe, setGlobe] = useState(true);
  const globeRef = useRef(globe);
  useLayoutEffect(() => {
    globeRef.current = globe;
  });
  const { container, map } = useBaseMap({
    center: HOME_VIEW.center,
    zoom: HOME_VIEW.zoom,
    onStyle: (m) => {
      m.setProjection({ type: globeRef.current ? "globe" : "mercator" });
      addLayers(m);
      setBare(m.getStyle().name === BARE);
      setStyleVersion((v) => v + 1);
    },
  });
  const [countries, setCountries] = useState<CountryCollection | null>(null);
  const [zoom, setZoom] = useState(HOME_VIEW.zoom);
  const [, setMoved] = useState(0);
  const [hover, setHover] = useState<{ code: string; x: number; y: number; w: number } | null>(null);

  // The 1:50m shapes (Malta, Singapore and other small countries included) load with the map, not with the page.
  useEffect(() => {
    let live = true;
    void import("world-atlas/countries-50m.json").then((m) => {
      if (live) setCountries(countryCollection((m.default ?? m) as unknown as Topology<{ countries: GeometryCollection }>));
    });
    return () => {
      live = false;
    };
  }, []);

  const ready = Boolean(map && styleVersion > 0);

  useEffect(() => {
    if (!map || !ready || !countries) return;
    (map.getSource("atlas-countries") as GeoJSONSource | undefined)?.setData(countries);
  }, [map, ready, styleVersion, countries]);

  const routeData = useMemo(() => routeCollection(routes), [routes]);
  useEffect(() => {
    if (!map || !ready) return;
    (map.getSource("atlas-routes") as GeoJSONSource | undefined)?.setData(routeData);
  }, [map, ready, styleVersion, routeData]);

  // Colours follow the statuses, the layer switches and the theme.
  useEffect(() => {
    if (!map || !ready) return;
    const c = readColors();
    const pairs = countryColorPairs(states, layers, c.status);
    // On the base map the land is already drawn; on the plain fallback the countries draw it themselves.
    const none = bare ? c.land : "rgba(0,0,0,0)";
    const fill: ExpressionSpecification | string = pairs.length ? (["match", ["get", "code"], ...pairs, none] as unknown as ExpressionSpecification) : none;
    map.setPaintProperty(FILL, "fill-color", fill);
    map.setPaintProperty(EDGE, "line-color", c.edge);
    map.setPaintProperty(FOCUS, "line-color", c.ink);
    for (const dash of ROUTE_DASHES) {
      const id = `atlas-route-${dash}`;
      map.setPaintProperty(id, "line-color", ["case", ["get", "set"], c.accent, c.muted]);
      map.setLayoutProperty(id, "visibility", layers.route ? "visible" : "none");
    }
  }, [map, ready, styleVersion, states, layers, resolvedTheme, bare]);

  // A style that fails to load (no key, a refused key, offline) falls back to the plain ocean.
  useEffect(() => {
    if (!map) return;
    const onError = (e: MapErrorEvent) => {
      if (map.isStyleLoaded() || map.getStyle()?.name === BARE) return;
      console.warn("[map] base map style failed to load; showing the countries on a plain background.", e.error?.message);
      map.setStyle(bareStyle());
    };
    map.on("error", onError);
    return () => {
      map.off("error", onError);
    };
  }, [map]);

  const focus = highlight ?? hover?.code ?? "";
  useEffect(() => {
    if (!map || !ready) return;
    map.setFilter(FOCUS, ["==", ["get", "code"], focus]);
  }, [map, ready, styleVersion, focus]);

  useEffect(() => {
    if (!map || !ready) return;
    map.setProjection({ type: globe ? "globe" : "mercator" });
  }, [map, ready, globe]);

  // Hover card and click on a country; the latest handler is read from a ref so the listeners stay put.
  const clickRef = useRef(onCountryClick);
  useLayoutEffect(() => {
    clickRef.current = onCountryClick;
  });
  useEffect(() => {
    if (!map) return;
    const canvas = map.getCanvas();
    const at = (e: MapLayerMouseEvent) => ({ x: e.point.x, y: e.point.y, w: map.getContainer().clientWidth });
    const onMove = (e: MapLayerMouseEvent) => {
      const code = e.features?.[0]?.properties?.code as string | undefined;
      if (!code) return;
      canvas.style.cursor = clickRef.current ? "pointer" : "";
      setHover({ code, ...at(e) });
    };
    const onLeave = () => {
      canvas.style.cursor = "";
      setHover(null);
    };
    const onClick = (e: MapLayerMouseEvent) => {
      if (isOnOverlay(e)) return;
      const code = e.features?.[0]?.properties?.code as string | undefined;
      if (code) clickRef.current?.(code, { x: e.point.x, y: e.point.y });
    };
    const onZoom = () => setZoom(map.getZoom());
    const onMoveEnd = () => setMoved((n) => n + 1);
    map.on("mousemove", FILL, onMove);
    map.on("mouseleave", FILL, onLeave);
    map.on("click", FILL, onClick);
    map.on("zoom", onZoom);
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("mousemove", FILL, onMove);
      map.off("mouseleave", FILL, onLeave);
      map.off("click", FILL, onClick);
      map.off("zoom", onZoom);
      map.off("moveend", onMoveEnd);
    };
  }, [map]);

  // Start framed on the route, like the old map; reset goes back to the same view.
  const routeBounds = useMemo(() => pinBounds(routes.flat()), [routes]);
  const goHome = (animate: boolean) => {
    if (!map) return;
    const duration = animate && !reduce ? 900 : 0;
    if (fitRoute && routeBounds && routes.flat().length > 1) map.fitBounds(routeBounds, { padding: 80, maxZoom: 4, duration });
    else map.easeTo({ center: [HOME_VIEW.center[1], HOME_VIEW.center[0]], zoom: HOME_VIEW.zoom, duration });
  };
  const placed = useRef(false);
  useEffect(() => {
    if (!map || !ready || placed.current) return;
    placed.current = true;
    goHome(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready]);

  const stops = useMemo<Stop[]>(
    () =>
      routes.flatMap((r) => {
        let n = 0;
        return r.map((p) => ({ ...p, n: p.home || p.minor ? 0 : ++n }));
      }),
    [routes],
  );
  const numbered = useMemo(() => stops.filter((s) => !s.home && !s.minor).map((s) => ({ ...s, id: `stop:${s.id}` })), [stops]);
  const plain = useMemo(() => stops.filter((s) => s.home || s.minor).map((s) => ({ ...s, id: `plain:${s.id}` })), [stops]);

  // Transport badges sit mid-leg and hide while a leg is too short on screen to hold one.
  const badges = map
    ? routes.flatMap((r, ri) =>
        r.slice(1).flatMap((to, i) => {
          const from = r[i]!;
          const a = map.project([from.lng, from.lat]);
          const b = map.project([to.lng, to.lat]);
          if (Math.hypot(a.x - b.x, a.y - b.y) < MIN_BADGE_PX) return [];
          const gc = transportMeta(to.mode).arc.greatCircle || !to.mode;
          const mid = gc ? arcMidpoint(from, to) : { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 };
          return [{ id: `leg:${ri}:${from.id}-${to.id}`, lat: mid.lat, lng: mid.lng, from, to }];
        }),
      )
    : [];

  const photoList = (zoom >= CITY_ZOOM ? photoBadges?.cities : photoBadges?.countries)?.map((b) => ({ ...b, id: `photo:${b.key}` })) ?? [];
  const cityList = useMemo(() => cities.map((c) => ({ ...c, id: `city:${c.id}` })), [cities]);

  const hoverInfo = hover ? getCountry(hover.code) : undefined;
  const hoverState = hover ? states[hover.code] : undefined;

  return (
    <div className={cn("relative isolate overflow-hidden [&_.maplibregl-ctrl-top-left]:hidden", className)}>
      <div ref={container} className="size-full" role="region" aria-label="World map of your countries" />

      {map && layers.route && (
        <>
          <PinLayer
            map={map}
            pins={badges}
            pinLabel={(l) => `${l.from.name ?? "Start"} → ${l.to.name ?? ""} · ${l.to.mode ? transportMeta(l.to.mode).label.toLowerCase() : "transport not set"}${l.to.note ? ` · ${l.to.note}` : ""}`}
            pinZ={() => 900}
            renderPin={(l) => {
              const meta = transportMeta(l.to.mode);
              return (
                <span className={cn("grid size-5 place-items-center rounded-full border-[1.5px] bg-surface", l.to.mode ? "border-accent text-accent" : "border-dashed border-border text-muted")}>
                  <meta.icon className="size-3" strokeWidth={2} />
                </span>
              );
            }}
          />
          <PinLayer
            map={map}
            pins={plain}
            pinLabel={(s) => (s.home ? `Home: ${s.name ?? ""}` : (s.name ?? "Stop"))}
            pinZ={() => 1000}
            renderPin={(s) =>
              s.home ? (
                <span className="grid size-4 place-items-center rounded-full border-[1.5px] border-ink bg-surface text-ink">
                  <House className="size-2.5" strokeWidth={2.4} />
                </span>
              ) : (
                <span className="block size-2 rounded-full border-[1.5px] border-surface bg-ink" />
              )
            }
          />
          <PinLayer
            map={map}
            pins={numbered}
            pinLabel={(s) => `${s.n}. ${s.name ?? s.code}`}
            pinZ={(s) => 2000 - s.n}
            renderPin={(s) => (
              <span className="relative grid size-4 place-items-center">
                {states[s.code]?.display === "ongoing" && <span className="pulse-ring absolute inset-0 rounded-full bg-accent" />}
                <span className="num relative grid size-4 place-items-center rounded-full border-[1.5px] border-surface bg-ink text-[9px] font-bold leading-none text-surface">{s.n}</span>
              </span>
            )}
            cluster={{
              radius: 28,
              label: (n) => `${n} stops`,
              onClick: "zoom",
              renderCluster: (n) => (
                <span className="num grid size-6 place-items-center rounded-full border-[1.5px] border-surface bg-accent text-[11px] font-bold text-bg shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_25%,transparent)]">{n}</span>
              ),
            }}
          />
        </>
      )}

      {map && layers.cities && zoom >= CITY_ZOOM && (
        <PinLayer
          map={map}
          pins={cityList}
          pinLabel={(c) => c.name}
          pinZ={() => 500}
          renderPin={(c) => (
            <span className="flex items-center gap-1">
              <span className="block size-2 rounded-full border-[1.5px] border-ink bg-surface" />
              {zoom >= LABEL_ZOOM && <span className="absolute left-3 whitespace-nowrap text-[10px] font-medium text-ink [paint-order:stroke] [-webkit-text-stroke:2.5px_var(--surface)]">{c.name}</span>}
            </span>
          )}
        />
      )}

      {map && layers.photos && photoList.length > 0 && (
        <PinLayer
          map={map}
          pins={photoList}
          pinLabel={(b) => `${b.count} photos in ${b.name}`}
          pinZ={() => 1500}
          renderPin={(b) => (
            <span data-testid="photo-badge" className="num flex h-5 items-center gap-1 rounded-full border-[1.5px] border-surface bg-ink px-1.5 text-[11px] font-semibold text-surface">
              <Camera className="size-3" strokeWidth={2} />
              {b.count}
            </span>
          )}
        />
      )}

      {hover && hoverInfo && (
        <div className="pointer-events-none absolute z-10 min-w-40 rounded-xl border border-border bg-surface px-3 py-2 text-sm shadow-lg" style={{ left: Math.max(8, Math.min(hover.x + 14, hover.w - 200)), top: hover.y + 14 }}>
          <div className="flex items-center gap-2 font-medium">
            <span className="text-lg leading-none">{hoverInfo.flag}</span> {hoverInfo.name}
          </div>
          {hoverState ? (
            <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: GEO_STATUS_META[hoverState.display ?? hoverState.status].color }} />
                {GEO_STATUS_META[hoverState.display ?? hoverState.status].label}
                {hoverState.tripTitle ? ` · ${hoverState.tripTitle}` : ""}
              </span>
              {(hoverState.arrive || hoverState.depart) && <span>{fmtRange(hoverState.arrive, hoverState.depart)}</span>}
            </div>
          ) : (
            <div className="mt-0.5 text-xs text-muted">Not in your trips · click to add</div>
          )}
        </div>
      )}

      <div className={cn("absolute bottom-9 right-3 z-10 flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm", controlsClassName)}>
        <button type="button" onClick={() => map?.zoomIn({ duration: reduce ? 0 : 280 })} className="grid size-10 place-items-center hover:bg-ink/5" aria-label="Zoom in">
          <Plus className="size-4" />
        </button>
        <button type="button" onClick={() => map?.zoomOut({ duration: reduce ? 0 : 280 })} className="grid size-10 place-items-center border-y border-border hover:bg-ink/5" aria-label="Zoom out">
          <Minus className="size-4" />
        </button>
        <button type="button" onClick={() => goHome(true)} className="grid size-10 place-items-center border-b border-border hover:bg-ink/5" aria-label="Reset view">
          <RotateCcw className="size-4" />
        </button>
        <button type="button" onClick={() => setGlobe((g) => !g)} className="grid size-10 place-items-center hover:bg-ink/5" aria-label={globe ? "Show flat map" : "Show globe"} aria-pressed={globe} title={globe ? "Flat map" : "Globe"}>
          {globe ? <FlatMap className="size-4" /> : <Globe2 className="size-4" />}
        </button>
      </div>
    </div>
  );
}
