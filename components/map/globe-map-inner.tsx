"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import type { ErrorEvent as MapErrorEvent, ExpressionSpecification, GeoJSONSource, MapLayerMouseEvent, StyleSpecification } from "maplibre-gl";
import type { Feature, FeatureCollection, LineString } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import { Camera, Clapperboard, Globe2, House, Map as FlatMap, Minus, Plus, RotateCcw } from "lucide-react";
import { getCountry } from "@/lib/countries";
import { fmtRange } from "@/lib/dates";
import { arcMidpoint } from "@/lib/geo";
import { countryCollection, countryColorPairs, dashInWidths, ROUTE_DASHES, routeCollection, type CountryCollection, type RouteLegProps, type StatusColors } from "@/lib/globe-map";
import { FILL_OPACITY, FILL_OPACITY_HOVER } from "@/lib/status-palette";
import { pinBounds } from "@/lib/map-pins";
import { GEO_STATUS_META } from "@/lib/status";
import { transportMeta } from "@/lib/transport";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import { isOnOverlay, PinLayer, useBaseMap, type MapLibreMap } from "./maplibre";
import type { GlobeMapProps } from "./globe-map";
import { RoutePlayer } from "./route-player";
import type { RoutePoint } from "./world-map";

const FILL = "atlas-country-fill";
const EDGE = "atlas-country-edge";
const FOCUS = "atlas-country-focus";
const BORDER = "atlas-country-border";
const LEG_HL = "atlas-route-highlight";
/** From this zoom on, city dots and per-city photo badges show (about the old map's 2.5× zoom). */
const CITY_ZOOM = 3;
/** Our city labels show with their dots, so the base map's own label for the same city can step aside. */
const LABEL_ZOOM = CITY_ZOOM;
/** A leg shorter than this on screen hides its transport badge. */
const MIN_BADGE_PX = 34;
const HOME_VIEW = { center: [15, 25] as [number, number], zoom: 1.4 };

/** The app's colours, read from its CSS variables: MapLibre can't use `var(--…)`. */
function readColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    status: { visited: v("--visited", "#0e7c7b"), planned: v("--planned", "#e59a27"), wishlist: v("--wishlist", "#7b6db0"), dream: v("--dream", "#97a3b4"), ongoing: v("--accent", "#e8532f") } satisfies StatusColors,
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
  if (!map.getSource("atlas-route-hl")) map.addSource("atlas-route-hl", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // See-through fills, so terrain, water and borders of the base map stay visible underneath.
  if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: "fill", source: "atlas-countries", paint: { "fill-color": "rgba(0,0,0,0)", "fill-opacity": FILL_OPACITY } }, before);
  if (!map.getLayer(EDGE)) map.addLayer({ id: EDGE, type: "line", source: "atlas-countries", paint: { "line-color": "#fff", "line-width": 0.6, "line-opacity": 0.6 } }, before);
  // A 1px outline in the full status colour keeps each country's status readable at that opacity.
  if (!map.getLayer(BORDER)) map.addLayer({ id: BORDER, type: "line", source: "atlas-countries", paint: { "line-color": "rgba(0,0,0,0)", "line-width": 1, "line-opacity": 0.95 } }, before);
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
      paint: { "line-color": "#e8532f", "line-width": ["get", "width"], "line-opacity": ["case", ["get", "ghost"], 0.5, ["get", "set"], 0.9, 0.7], ...(pattern ? { "line-dasharray": pattern } : {}) },
    });
  }
  if (!map.getLayer(LEG_HL)) map.addLayer({ id: LEG_HL, type: "line", source: "atlas-route-hl", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#e8532f", "line-width": 5, "line-opacity": 0.85 } });
}

/** Label layers of the base map that name cities and towns (not countries, seas, roads or POIs). */
const PLACE_LABEL = /(place|city|cities|town|capital|village|settlement|locality|populated)/i;
const NOT_A_PLACE = /(country|countries|state|province|ocean|sea|water|road|street|poi|park|airport|island)/i;

/**
 * Hides the base map's label wherever our own city label names the same place, so a name never shows twice.
 * `saved` keeps each layer's own opacity, to restore it; a zoom curve can't sit inside a `case`, so such layers are left alone.
 */
function hideBaseLabels(map: MapLibreMap, names: string[], saved: Map<string, { text: unknown; icon: unknown }>) {
  for (const l of map.getStyle().layers ?? []) {
    if (l.type !== "symbol" || l.id.startsWith("atlas") || !PLACE_LABEL.test(l.id) || NOT_A_PLACE.test(l.id)) continue;
    if (!saved.has(l.id)) saved.set(l.id, { text: map.getPaintProperty(l.id, "text-opacity"), icon: map.getPaintProperty(l.id, "icon-opacity") });
    const own = saved.get(l.id)!;
    for (const [prop, orig] of [["text-opacity", own.text], ["icon-opacity", own.icon]] as const) {
      if (orig !== undefined && typeof orig !== "number") continue;
      const base = typeof orig === "number" ? orig : 1;
      const value = names.length ? (["case", ["in", ["get", "name"], ["literal", names]], 0, base] as unknown as ExpressionSpecification) : orig;
      map.setPaintProperty(l.id, prop, value as ExpressionSpecification | number | undefined);
    }
  }
}

type Stop = RoutePoint & { n: number };

/** Both ends of one leg (by its key), as pins. */
function legEndsOf(routes: RoutePoint[][], legKey: string | null | undefined): RoutePoint[] {
  if (!legKey) return [];
  for (const r of routes) {
    const i = r.findIndex((p) => p.legKey === legKey);
    if (i > 0) return [r[i - 1]!, r[i]!].map((p, j) => ({ ...p, id: `hl:${j}:${p.id}` }));
  }
  return [];
}

export default function GlobeMapInner({ states, routes = [], cities = [], photoBadges, layers, onCountryClick, highlight, highlightLeg, playTrip, className, controlsClassName, fitRoute = true }: GlobeMapProps) {
  const t = useTranslations();
  const reduce = useReducedMotion();
  const { resolvedTheme } = useTheme();
  const [styleVersion, setStyleVersion] = useState(0);
  const [bare, setBare] = useState(false);
  const [globe, setGlobe] = useState(true);
  const [playing, setPlaying] = useState(false);
  const canPlay = Boolean(playTrip && playTrip.legs.some((l) => l.from.lat != null && l.to.lat != null));
  // While the route plays, its own line and icon take the place of the static route.
  const routeOn = layers.route && !playing;
  const globeRef = useRef(globe);
  const savedLabels = useRef(new Map<string, { text: unknown; icon: unknown }>());
  useLayoutEffect(() => {
    globeRef.current = globe;
  });
  const { container, map } = useBaseMap({
    center: HOME_VIEW.center,
    zoom: HOME_VIEW.zoom,
    onStyle: (m) => {
      m.setProjection({ type: globeRef.current ? "globe" : "mercator" });
      savedLabels.current.clear();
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
    const match = (fallback: string): ExpressionSpecification | string => (pairs.length ? (["match", ["get", "code"], ...pairs, fallback] as unknown as ExpressionSpecification) : fallback);
    map.setPaintProperty(FILL, "fill-color", match(none));
    map.setPaintProperty(BORDER, "line-color", match("rgba(0,0,0,0)"));
    map.setPaintProperty(EDGE, "line-color", c.edge);
    // The base map draws its own borders; the plain fallback needs ours.
    map.setLayoutProperty(EDGE, "visibility", bare ? "visible" : "none");
    map.setPaintProperty(FOCUS, "line-color", c.ink);
    for (const dash of ROUTE_DASHES) {
      const id = `atlas-route-${dash}`;
      map.setPaintProperty(id, "line-color", ["case", ["get", "set"], c.accent, c.muted]);
      map.setLayoutProperty(id, "visibility", routeOn ? "visible" : "none");
    }
    map.setPaintProperty(LEG_HL, "line-color", c.accent);
  }, [map, ready, styleVersion, states, layers, routeOn, resolvedTheme, bare]);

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
    // The country under the pointer (or picked in the panel) shows its colour a little stronger.
    const base = bare ? 0.9 : FILL_OPACITY;
    map.setPaintProperty(FILL, "fill-opacity", focus ? ["case", ["==", ["get", "code"], focus], bare ? 1 : FILL_OPACITY_HOVER, base] : base);
  }, [map, ready, styleVersion, focus, bare]);

  // The leg hovered in the route panel: a thicker line over it.
  const legLine = useMemo<FeatureCollection<LineString, RouteLegProps>>(
    () => ({ type: "FeatureCollection", features: highlightLeg ? routeData.features.filter((f: Feature<LineString, RouteLegProps>) => f.properties.legKey === highlightLeg) : [] }),
    [highlightLeg, routeData],
  );
  useEffect(() => {
    if (!map || !ready) return;
    (map.getSource("atlas-route-hl") as GeoJSONSource | undefined)?.setData(legLine);
  }, [map, ready, styleVersion, legLine]);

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

  // Where our city labels show, the base map's label for the same city steps aside.
  const ownLabels = useMemo(() => (layers.cities && zoom >= LABEL_ZOOM ? [...new Set(cities.map((c) => c.name))] : []), [layers.cities, zoom, cities]);
  const labelKey = ownLabels.join("|");
  useEffect(() => {
    if (!map || !ready || bare) return;
    hideBaseLabels(map, ownLabels, savedLabels.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, styleVersion, labelKey, bare]);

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
  // The way back ends at the same home pin the route starts from.
  const plain = useMemo(() => stops.filter((s) => (s.home && !s.ret) || s.minor).map((s, i) => ({ ...s, id: `plain:${i}:${s.id}` })), [stops]);
  // Both ends of the leg hovered in the route panel.
  const legEnds = useMemo(() => legEndsOf(routes, highlightLeg), [highlightLeg, routes]);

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
          return [{ id: `leg:${ri}:${from.id}-${to.id}`, lat: mid.lat, lng: mid.lng, from, to, ghost: Boolean(to.ghost) }];
        }),
      )
    : [];

  const photoList = (zoom >= CITY_ZOOM ? photoBadges?.cities : photoBadges?.countries)?.map((b) => ({ ...b, id: `photo:${b.key}` })) ?? [];
  const cityList = useMemo(() => cities.map((c) => ({ ...c, id: `city:${c.id}` })), [cities]);

  const hoverInfo = hover ? getCountry(hover.code) : undefined;
  const hoverState = hover ? states[hover.code] : undefined;

  return (
    <div className={cn("relative isolate overflow-hidden [&_.maplibregl-ctrl-top-left]:hidden", className)}>
      <div ref={container} className="size-full" role="region" aria-label={t("map.worldLabel")} />

      {map && routeOn && (
        <>
          <PinLayer
            map={map}
            pins={badges}
            pinLabel={(l) => (l.ghost ? t("map.returnNotBooked", { place: l.to.name ?? t("map.homeLower") }) : `${l.from.name ?? t("map.start")} → ${l.to.name ?? ""} · ${l.to.mode ? transportMeta(l.to.mode).label.toLowerCase() : t("map.transportNotSet")}${l.to.note ? ` · ${l.to.note}` : ""}`)}
            pinZ={() => 900}
            renderPin={(l) => {
              if (l.ghost)
                return <span className="whitespace-nowrap rounded-full border border-dashed border-muted/60 bg-surface/90 px-1.5 py-0.5 text-[10px] font-medium text-muted">{t("map.returnNotBookedShort")}</span>;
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
            pinLabel={(s) => (s.home ? t("map.homeNamed", { name: s.name ?? "" }) : (s.name ?? t("map.stop")))}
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
              label: (n) => tr("units.stops", { count: n }),
              onClick: "zoom",
              renderCluster: (n) => (
                <span className="num grid size-6 place-items-center rounded-full border-[1.5px] border-surface bg-accent text-[11px] font-bold text-bg shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_25%,transparent)]">{n}</span>
              ),
            }}
          />
          {legEnds.length > 0 && (
            <PinLayer
              map={map}
              pins={legEnds}
              pinLabel={(p) => p.name ?? ""}
              pinZ={() => 6000}
              openTip={legEnds[1]?.id ?? null}
              renderPin={() => <span className="pointer-events-none block size-6 rounded-full border-[2.5px] border-accent bg-accent/20 shadow-[0_0_0_3px_var(--surface)]" />}
            />
          )}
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
          pinLabel={(b) => t("trips.overview.weatherTitle", { place: tr("units.photos", { count: b.count }), month: b.name })}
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
            <div className="mt-0.5 text-xs text-muted">{t("map.notInTripsAdd")}</div>
          )}
        </div>
      )}

      <div className={cn("absolute bottom-9 right-3 z-10 flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm", controlsClassName)}>
        <button type="button" onClick={() => map?.zoomIn({ duration: reduce ? 0 : 280 })} className="grid size-10 place-items-center hover:bg-ink/5" aria-label={t("common.zoomIn")}>
          <Plus className="size-4" />
        </button>
        <button type="button" onClick={() => map?.zoomOut({ duration: reduce ? 0 : 280 })} className="grid size-10 place-items-center border-y border-border hover:bg-ink/5" aria-label={t("common.zoomOut")}>
          <Minus className="size-4" />
        </button>
        <button type="button" onClick={() => goHome(true)} className="grid size-10 place-items-center border-b border-border hover:bg-ink/5" aria-label={t("common.resetView")}>
          <RotateCcw className="size-4" />
        </button>
        <button type="button" onClick={() => setGlobe((g) => !g)} className={cn("grid size-10 place-items-center hover:bg-ink/5", canPlay && "border-b border-border")} aria-label={globe ? t("map.showFlat") : t("map.showGlobe")} aria-pressed={globe} title={globe ? t("map.flat") : t("map.globe")}>
          {globe ? <FlatMap className="size-4" /> : <Globe2 className="size-4" />}
        </button>
        {canPlay && (
          <button type="button" onClick={() => setPlaying((p) => !p)} className={cn("grid size-10 place-items-center hover:bg-ink/5", playing && "bg-accent-soft text-accent")} aria-label={playing ? t("map.stopPlaying") : playTrip ? t("map.playRouteOf", { trip: playTrip.title }) : t("map.playRoute")} aria-pressed={playing} title={t("map.playRoute")}>
            <Clapperboard className="size-4" />
          </button>
        )}
      </div>
      {map && playing && playTrip && (
        <RoutePlayer
          key={playTrip.id}
          map={map}
          trip={playTrip}
          onClose={() => {
            setPlaying(false);
            goHome(true);
          }}
        />
      )}
    </div>
  );
}
