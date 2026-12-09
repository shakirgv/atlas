"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { pluralize } from "@/lib/plural";
import { animate } from "framer-motion";
import { geoNaturalEarth1, geoPath, geoGraticule10 } from "d3-geo";
import { select } from "d3-selection";
import "d3-transition";
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import { Camera, House, Minus, Plane, Plus, RotateCcw } from "lucide-react";
import world from "world-atlas/countries-110m.json";
import { getCountryByCcn3 } from "@/lib/countries";
import { fmtRange } from "@/lib/dates";
import { GEO_STATUS_META } from "@/lib/status";
import { arcMidpoint } from "@/lib/geo";
import { clusterStops, clusterView, focusView, frameView, MAX_ZOOM, visibleRect, type MapRect } from "@/lib/map-view";
import { transportMeta, TRANSPORT_META } from "@/lib/transport";
import { TRANSPORT_MODES, type TransportMode } from "@/lib/types";
import type { MapCountryState } from "@/lib/map-status";
import { FILL_OPACITY } from "@/lib/status-palette";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import type { PhotoBadge } from "@/lib/photo-pins";

const W = 960;
const H = 500;
const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
// Ignore features without an id (e.g. Kosovo, N. Cyprus, Somaliland in 110m).
const FEATURES = (feature(topo, topo.objects.countries) as FeatureCollection<Geometry>).features.filter((f) => f.id !== undefined && f.id !== null && f.id !== "");
const projection = geoNaturalEarth1().fitExtent(
  [
    [4, 4],
    [W - 4, H - 4],
  ],
  { type: "Sphere" },
);
const path = geoPath(projection);
/** Where the cropped map ends: just south of Cape Horn, leaving Antarctica out. */
const CROPPED_H = Math.ceil(projection([0, -58])![1]);
const ANTARCTICA = "010";
/** The map's own projection, for drawing extra marks over the same shapes (viewBox 960 × 500). */
export const MAP_SIZE = { width: W, height: H, croppedHeight: CROPPED_H };
export function projectLngLat(lng: number, lat: number): [number, number] | null {
  return projection([lng, lat]);
}
const SPHERE = path({ type: "Sphere" }) ?? "";
const GRATICULE = path(geoGraticule10()) ?? "";
export const SHAPES = FEATURES.map((f: Feature<Geometry>) => {
  const info = getCountryByCcn3(String(f.id));
  return { id: String(f.id), code: info?.cca2 ?? null, name: info?.name ?? "", flag: info?.flag ?? "", d: path(f) ?? "", feature: f };
});

/**
 * Screen positions get rounded: Node and the browser can differ in the last digits of the same
 * calculation, and React reports that as a hydration mismatch. A hundredth of a unit can't be seen.
 */
const r2 = (n: number) => Math.round(n * 100) / 100;

function focusTransform(focus: { lat: number; lng: number }[], rect: MapRect, height: number) {
  const pts = focus.map((p) => projection([p.lng, p.lat])).filter((p): p is [number, number] => Boolean(p));
  return focusView(pts.map(([x, y]) => ({ x, y })), rect, W, height);
}

/** Zoom transform that frames the given route points (with padding), capped so context stays visible. */
function fitTransform(routes: RoutePoint[][], maxK: number, rect: MapRect) {
  const pts = routes.flat().map((p) => projection([p.lng, p.lat])).filter((p): p is [number, number] => Boolean(p));
  if (pts.length < 2) return { k: 1, x: 0, y: 0 };
  return frameView(pts.map(([x, y]) => ({ x, y })), rect, W, H, { maxK });
}

export type { MapCountryState };
export type RoutePoint = {
  id: string;
  code: string;
  lat: number;
  lng: number;
  name?: string;
  /** How I get HERE from the previous point (first point: from home). */
  mode?: string | null;
  note?: string | null;
  /** The home point that starts a route (not numbered). */
  home?: boolean;
  /** A later stop inside the same country (small dot instead of a number). */
  minor?: boolean;
  /** The way back home at the end of a trip. */
  ret?: boolean;
  /** A leg that isn't booked yet, drawn as a faint dotted reminder (the way home). */
  ghost?: boolean;
  /** The trip leg (lib/trip-legs.ts) that arrives here, for highlighting it from the route panel. */
  legKey?: string;
};

export type RouteLeg = { key: string; from: RoutePoint; to: RoutePoint; d: string; mid: [number, number]; mode: string | null; greatCircle: boolean; length: number };

/** The way home before it's booked: a faint dotted line. */
export const GHOST_DASH = "1 5";

/** A leg shorter than this on screen hides its badge, so short hops do not pile up until I zoom in. */
const MIN_BADGE_LENGTH = 34;

/** Build drawable legs: flights follow the great circle, ground modes a straight projected line. */
export function buildRouteLegs(route: RoutePoint[], proj = projection): RouteLeg[] {
  const p = geoPath(proj);
  return route.slice(1).map((to, i) => {
    const from = route[i]!;
    const meta = transportMeta(to.mode);
    const a = proj([from.lng, from.lat]) ?? [0, 0];
    const b = proj([to.lng, to.lat]) ?? [0, 0];
    const gc = meta.arc.greatCircle || !to.mode;
    const d = gc ? (p({ type: "LineString", coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }) ?? "") : `M${a[0]},${a[1]}L${b[0]},${b[1]}`;
    const m = gc ? arcMidpoint(from, to) : null;
    const mid = (m ? proj([m.lng, m.lat]) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) ?? [0, 0];
    return { key: `${from.id}-${to.id}`, from, to, d, mid: [r2(mid[0]), r2(mid[1])] as [number, number], mode: to.mode ?? null, greatCircle: gc, length: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  });
}

/** Transport modes used in the given routes (for the legend). */
export function modesInUse(routes: RoutePoint[][]): TransportMode[] {
  const set = new Set(routes.flatMap((r) => r.slice(1).map((p) => p.mode)).filter(Boolean));
  return TRANSPORT_MODES.filter((m) => set.has(m));
}
export type MapCity = { id: string; name: string; lat: number; lng: number };
export type Layers = { visited: boolean; planned: boolean; wishlist: boolean; dream: boolean; route: boolean; cities: boolean; photos: boolean };
/** Dream countries (someday trips) stay hidden until their chip is switched on. */
export const DEFAULT_LAYERS: Layers = { visited: true, planned: true, wishlist: true, dream: false, route: true, cities: true, photos: false };
/** From this zoom on, badges and dots switch from per country to per city. */
const CITY_ZOOM = 2.5;

export function WorldMap({
  states,
  routes = [],
  cities = [],
  photoBadges,
  layers = DEFAULT_LAYERS,
  compact,
  onCountryClick,
  highlight,
  className,
  controlsClassName,
  fitRoute = true,
  focus,
  cropSouth,
  translucent,
}: {
  states: Record<string, MapCountryState>;
  routes?: RoutePoint[][];
  cities?: MapCity[];
  photoBadges?: { cities: PhotoBadge[]; countries: PhotoBadge[] };
  layers?: Layers;
  compact?: boolean;
  onCountryClick?: (code: string, point: { x: number; y: number }) => void;
  highlight?: string | null;
  className?: string;
  controlsClassName?: string;
  /** Start zoomed to frame the route. */
  fitRoute?: boolean;
  /** Keep these points framed, moving there when they change. Takes over from `fitRoute`. */
  focus?: { lat: number; lng: number }[];
  /** Leave out Antarctica and the empty sea around it. */
  cropSouth?: boolean;
  /** Paint fills at the World Map page's opacity over the land colour, and Dream as a faint grey. */
  translucent?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const placed = useRef(false);
  const viewH = cropSouth ? CROPPED_H : H;
  const rect = useMemo(() => visibleRect(box, W, viewH), [box, viewH]);
  const initial = useMemo(() => (focus ? focusTransform(focus, rect, viewH) : fitRoute ? fitTransform(routes, compact ? 2.2 : 3, rect) : { k: 1, x: 0, y: 0 }), [focus, fitRoute, routes, compact, rect, viewH]);
  const [t, setT] = useState(initial);
  const shown = useRef(initial);
  const measured = useRef<typeof focus | null>(null);
  const [hover, setHover] = useState<{ code: string; x: number; y: number; w?: number } | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const svg = svgRef.current;
    if (compact || !svg) return;
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .translateExtent([
        [0, 0],
        [W, H],
      ])
      .on("zoom", (e) => setT({ k: e.transform.k, x: e.transform.x, y: e.transform.y }));
    zoomRef.current = z;
    select(svg).call(z).on("dblclick.zoom", null);
    return () => {
      select(svg).on(".zoom", null);
    };
  }, [compact]);

  const fits = Boolean(focus);
  useEffect(() => {
    const wrap = wrapRef.current;
    if ((compact && !fits) || !wrap) return;
    const observer = new ResizeObserver(([entry]) => {
      const [w, h] = [Math.round(entry!.contentRect.width), Math.round(entry!.contentRect.height)];
      if (w && h) setBox((b) => (b?.w === w && b.h === h ? b : { w, h }));
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [compact, fits]);

  // Another trip glides into view. The first measurement and a resize jump straight there.
  useEffect(() => {
    if (!focus) return;
    const from = shown.current;
    const moved = measured.current !== null && measured.current !== focus;
    if (box) measured.current = focus;
    const place = (v: typeof from) => {
      shown.current = v;
      setT(v);
    };
    const controls = animate(0, 1, {
      duration: moved && !reduce ? 0.8 : 0,
      ease: "easeInOut",
      onUpdate: (p) => place({ k: from.k + (initial.k - from.k) * p, x: from.x + (initial.x - from.x) * p, y: from.y + (initial.y - from.y) * p }),
      onComplete: () => place(initial),
    });
    return () => controls.stop();
  }, [initial, focus, box, reduce]);

  // Zoom limits follow the element, so the map can be panned to any edge of the box it fills.
  useEffect(() => {
    const svg = svgRef.current;
    const z = zoomRef.current;
    if (!svg || !z || !box) return;
    z.extent([
      [rect.x0, rect.y0],
      [rect.x1, rect.y1],
    ]);
    if (placed.current) select(svg).call(z.translateBy, 0, 0);
    else select(svg).call(z.transform, zoomIdentity.translate(initial.x, initial.y).scale(initial.k));
    placed.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  const zoomBy = (f: number) => svgRef.current && zoomRef.current && select(svgRef.current).transition().duration(reduce ? 0 : 280).call(zoomRef.current.scaleBy, f);
  const reset = () =>
    svgRef.current && zoomRef.current && select(svgRef.current).transition().duration(reduce ? 0 : 320).call(zoomRef.current.transform, zoomIdentity.translate(initial.x, initial.y).scale(initial.k));

  const fillFor = (code: string | null) => {
    if (!code) return "var(--land)";
    const s = states[code];
    if (!s) return "var(--land)";
    if (!layers[s.status]) return "var(--land)";
    if (s.display === "ongoing" && !translucent) return "var(--accent)";
    const color = GEO_STATUS_META[s.status].color;
    if (!translucent) return color;
    const pct = Math.round((s.status === "dream" ? FILL_OPACITY / 2 : FILL_OPACITY) * 100);
    return `color-mix(in srgb, ${color} ${pct}%, var(--land))`;
  };

  const arcs = useMemo(() => routes.map((r) => buildRouteLegs(r)), [routes]);
  const stops = useMemo(
    () =>
      routes.flatMap((r) => {
        let n = 0;
        return r.map((p) => {
          const xy = projection([p.lng, p.lat]) ?? [0, 0];
          return { ...p, n: p.home || p.minor ? 0 : ++n, x: r2(xy[0]), y: r2(xy[1]) };
        });
      }),
    [routes],
  );
  const clusters = useMemo(() => (compact ? [] : clusterStops(stops.filter((s) => !s.home && !s.minor), t.k).filter((c) => c.members.length > 1)), [compact, stops, t.k]);
  const clusteredStops = useMemo(() => new Set(clusters.flatMap((c) => c.members.map((m) => m.id))), [clusters]);
  const clusterOfCountry = useMemo(() => new Map(clusters.flatMap((c, i) => c.members.map((m) => [m.code, i] as const))), [clusters]);
  const zoomToCluster = (members: { x: number; y: number }[]) => {
    if (!svgRef.current || !zoomRef.current) return;
    const v = clusterView(members, rect, W, H, t.k);
    select(svgRef.current).transition().duration(reduce ? 0 : 420).call(zoomRef.current.transform, zoomIdentity.translate(v.x, v.y).scale(v.k));
  };
  const [hoverLeg, setHoverLeg] = useState<{ leg: RouteLeg; x: number; y: number; w: number } | null>(null);
  const cityDots = useMemo(
    () =>
      cities.map((c) => {
        const xy = projection([c.lng, c.lat]) ?? [0, 0];
        return { ...c, xy: [r2(xy[0]), r2(xy[1])] };
      }),
    [cities],
  );
  const hoverState = hover ? states[hover.code] : undefined;
  const hoverShape = hover ? SHAPES.find((s) => s.code === hover.code) : undefined;
  const inv = 1 / t.k;

  const localPoint = (e: React.MouseEvent | React.PointerEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
  };

  return (
    <div ref={wrapRef} className={cn("relative select-none overflow-hidden", !compact && !box && "invisible", className)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${viewH}`}
        className={cn("block size-full", !compact && "cursor-grab active:cursor-grabbing")}
        role="img"
        aria-label="World map of your countries"
        preserveAspectRatio="xMidYMid meet"
        onMouseLeave={() => setHover(null)}
      >
        <g transform={`translate(${t.x},${t.y}) scale(${t.k})`}>
          <path d={SPHERE} fill="var(--ocean)" />
          <path d={GRATICULE} fill="none" stroke="var(--border)" strokeWidth={0.5} vectorEffect="non-scaling-stroke" opacity={0.7} />
          {SHAPES.map((s) => {
            if (cropSouth && s.id === ANTARCTICA) return null;
            const st = s.code ? states[s.code] : undefined;
            return (
              <path
                key={s.id}
                d={s.d}
                fill={fillFor(s.code)}
                fillOpacity={st && st.status === "wishlist" && !translucent ? 0.85 : 1}
                stroke={highlight && s.code === highlight ? "var(--ink)" : "var(--land-stroke)"}
                strokeWidth={highlight && s.code === highlight ? 1.5 : 0.6}
                vectorEffect="non-scaling-stroke"
                className={cn("transition-[fill] duration-200", s.code && onCountryClick && "cursor-pointer hover:brightness-[0.92] dark:hover:brightness-125")}
                onMouseMove={(e) => s.code && setHover({ code: s.code, ...localPoint(e) })}
                onClick={(e) => s.code && onCountryClick?.(s.code, localPoint(e))}
              >
                <title>{s.name}</title>
              </path>
            );
          })}
          {layers.route &&
            arcs.map((list, ri) =>
              list.map((a, i) => {
                const meta = transportMeta(a.mode);
                const ghost = Boolean(a.to.ghost);
                const solid = !meta.arc.dash && !ghost;
                return (
                  <g key={`${ri}-${a.key}`}>
                    <path
                      d={a.d}
                      fill="none"
                      stroke={a.mode && !ghost ? "var(--accent)" : "var(--muted)"}
                      strokeWidth={ghost ? 1.4 : meta.arc.width}
                      strokeOpacity={ghost ? 0.45 : a.mode ? 0.9 : 0.7}
                      strokeLinecap="round"
                      strokeDasharray={solid ? undefined : ghost ? GHOST_DASH : meta.arc.dash!}
                      vectorEffect="non-scaling-stroke"
                      pathLength={solid ? 1 : undefined}
                      className={reduce ? undefined : solid ? "arc-draw" : "arc-fade"}
                      style={reduce ? undefined : { animationDelay: `${i * 0.18}s` }}
                    />
                    {!reduce && solid && a.mode && meta.arc.width > 2 && (
                      <path d={a.d} fill="none" stroke="var(--surface)" strokeWidth={1.2} strokeOpacity={0.9} vectorEffect="non-scaling-stroke" className="arc-flow" style={{ animationDelay: `${1.4 + i * 0.18}s` }} />
                    )}
                    {!reduce && a.mode === "flight" && (
                      <g className="pointer-events-none">
                        <animateMotion dur={`${9 + i * 1.3}s`} repeatCount="indefinite" path={a.d} rotate="auto" begin={`${1.2 + i * 0.4}s`} />
                        <g transform={`scale(${inv * (compact ? 0.8 : 1)}) rotate(45)`}>
                          <Plane x={-6} y={-6} width={12} height={12} color="var(--ink)" fill="var(--surface)" strokeWidth={1.6} />
                        </g>
                      </g>
                    )}
                  </g>
                );
              }),
            )}
          {layers.cities &&
            t.k > CITY_ZOOM &&
            cityDots.map((c) => (
              <g key={c.id} transform={`translate(${c.xy[0]},${c.xy[1]}) scale(${inv})`}>
                <circle r={3.5} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.2} />
                {t.k > 4 && (
                  <text x={6} y={3.5} fontSize={10} fontWeight={500} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2.5} paintOrder="stroke">
                    {c.name}
                  </text>
                )}
              </g>
            ))}
          {layers.route &&
            arcs.flat().filter((a) => !a.to.ghost && a.length * t.k >= MIN_BADGE_LENGTH && (clusterOfCountry.get(a.from.code) === undefined || clusterOfCountry.get(a.from.code) !== clusterOfCountry.get(a.to.code))).map((a) => {
              const meta = transportMeta(a.mode);
              const Icon = meta.icon;
              return (
                <g
                  key={`badge-${a.key}`}
                  transform={`translate(${a.mid[0]},${a.mid[1]}) scale(${inv * (compact ? 0.75 : 1)})`}
                  className={compact ? undefined : "cursor-help"}
                  onMouseEnter={(e) => !compact && setHoverLeg({ leg: a, ...localPoint(e) } as { leg: RouteLeg; x: number; y: number; w: number })}
                  onMouseLeave={() => setHoverLeg(null)}
                  role="img"
                  aria-label={`${a.from.name ?? ""} to ${a.to.name ?? ""} by ${a.mode ? meta.label.toLowerCase() : "unknown transport"}`}
                >
                  <circle r={10} fill="var(--surface)" stroke={a.mode ? "var(--accent)" : "var(--border)"} strokeWidth={1.5} strokeDasharray={a.mode ? undefined : "2 2"} />
                  <Icon x={-6} y={-6} width={12} height={12} color={a.mode ? "var(--accent)" : "var(--muted)"} strokeWidth={2} />
                </g>
              );
            })}
          {layers.route &&
            stops.map((s) => {
              if (s.home) {
                if (s.ret) return null;
                return (
                  <g key={`home-${s.id}`} transform={`translate(${s.x},${s.y}) scale(${inv * (compact ? 0.9 : 1)})`} role="img" aria-label={`Home: ${s.name ?? ""}`}>
                    <circle r={8} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} />
                    <House x={-5} y={-5} width={10} height={10} color="var(--ink)" strokeWidth={2.2} />
                  </g>
                );
              }
              if (s.minor) {
                if (clusterOfCountry.has(s.code)) return null;
                return (
                  <g key={`stop-${s.id}`} transform={`translate(${s.x},${s.y}) scale(${inv * (compact ? 0.9 : 1)})`} role="img" aria-label={s.name ?? "Stop"}>
                    <circle r={4} fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.5} />
                  </g>
                );
              }
              if (clusteredStops.has(s.id)) return null;
              const ongoing = states[s.code]?.display === "ongoing";
              return (
                <g key={`stop-${s.id}`} transform={`translate(${s.x},${s.y}) scale(${inv * (compact ? 0.9 : 1)})`}>
                  {ongoing && <circle r={9} fill="var(--accent)" className="pulse-ring" />}
                  <circle r={8} fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.5} />
                  <text textAnchor="middle" dy="0.35em" fontSize={9} fontWeight={700} fill="var(--surface)" className="num">
                    {s.n}
                  </text>
                </g>
              );
            })}
          {layers.route &&
            clusters.map((c) => {
              const label = `${pluralize(c.members.length, "stop")}: ${c.members.map((m) => `${m.n}. ${m.name ?? m.code}`).join(", ")}`;
              return (
                <g
                  key={c.members[0]!.id}
                  data-testid="route-cluster"
                  transform={`translate(${r2(c.x)},${r2(c.y)}) scale(${inv})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${label}. Zoom in`}
                  className="cursor-pointer"
                  onClick={() => zoomToCluster(c.members)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    zoomToCluster(c.members);
                  }}
                >
                  <title>{label}</title>
                  {c.members.some((m) => states[m.code]?.display === "ongoing") && <circle r={12} fill="var(--accent)" className="pulse-ring" />}
                  <circle r={16} fill="var(--accent)" fillOpacity={0.25} />
                  <circle r={12} fill="var(--accent)" stroke="var(--surface)" strokeWidth={1.5} />
                  <text textAnchor="middle" dy="0.35em" fontSize={11} fontWeight={700} fill="var(--bg)" className="num">
                    {c.members.length}
                  </text>
                </g>
              );
            })}
          {layers.photos &&
            (t.k > CITY_ZOOM ? photoBadges?.cities : photoBadges?.countries)?.map((b) => {
              const xy = projection([b.lng, b.lat]);
              if (!xy) return null;
              const label = String(b.count);
              const width = 24 + label.length * 7;
              return (
                <g key={b.key} data-testid="photo-badge" transform={`translate(${r2(xy[0])},${r2(xy[1])}) scale(${inv})`} role="img" aria-label={`${pluralize(b.count, "photo")} in ${b.name}`}>
                  <title>{`${pluralize(b.count, "photo")} in ${b.name}`}</title>
                  <g transform="translate(14,-22)">
                    <rect x={0} y={0} width={width} height={20} rx={10} fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.5} />
                    <Camera x={5} y={4} width={12} height={12} color="var(--surface)" strokeWidth={2} />
                    <text x={20} y={14} fontSize={11} fontWeight={600} fill="var(--surface)" className="num">
                      {label}
                    </text>
                  </g>
                </g>
              );
            })}
        </g>
      </svg>

      {hover && hoverShape && !compact && (
        <div
          className="pointer-events-none absolute z-10 min-w-40 rounded-xl border border-border bg-surface px-3 py-2 text-sm shadow-lg"
          style={{ left: Math.min(hover.x + 14, (hover.w ?? 0) - 200), top: hover.y + 14 }}
        >
          <div className="flex items-center gap-2 font-medium">
            <span className="text-lg leading-none">{hoverShape.flag}</span> {hoverShape.name}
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

      {hoverLeg && !compact && (
        <div className="pointer-events-none absolute z-10 rounded-xl border border-border bg-surface px-3 py-2 text-sm shadow-lg" style={{ left: Math.min(hoverLeg.x + 14, hoverLeg.w - 260), top: hoverLeg.y + 14 }}>
          <p className="font-medium">
            {hoverLeg.leg.from.name ?? "Start"} → {hoverLeg.leg.to.name ?? ""}
          </p>
          <p className="text-xs text-muted">
            {[hoverLeg.leg.mode ? transportMeta(hoverLeg.leg.mode).label.toLowerCase() : "transport not set", hoverLeg.leg.to.note].filter(Boolean).join(" · ")}
          </p>
        </div>
      )}

      {!compact && (
        <div className={cn("absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm", controlsClassName)}>
          <button type="button" onClick={() => zoomBy(1.6)} className="grid size-10 place-items-center hover:bg-ink/5" aria-label="Zoom in">
            <Plus className="size-4" />
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.6)} className="grid size-10 place-items-center border-y border-border hover:bg-ink/5" aria-label="Zoom out">
            <Minus className="size-4" />
          </button>
          <button type="button" onClick={reset} className="grid size-10 place-items-center hover:bg-ink/5" aria-label="Reset zoom">
            <RotateCcw className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export function MapLegend({ layers, onToggle, className, modes = [], hasPhotos, hasDream }: { layers: Layers; onToggle?: (key: keyof Layers) => void; className?: string; modes?: TransportMode[]; hasPhotos?: boolean; hasDream?: boolean }) {
  const items: { key: keyof Layers; label: string; color: string }[] = [
    { key: "visited", label: "Visited", color: "var(--visited)" },
    { key: "planned", label: "Planned", color: "var(--planned)" },
    { key: "wishlist", label: "Wishlist", color: "var(--wishlist)" },
    ...(hasDream ? [{ key: "dream" as const, label: "Dream", color: "var(--dream)" }] : []),
    { key: "route", label: "Route", color: "var(--accent)" },
    { key: "cities", label: "Cities", color: "var(--ink)" },
    ...(hasPhotos ? [{ key: "photos" as const, label: "Photos", color: "var(--ink)" }] : []),
  ];
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="group" aria-label="Map layers">
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          aria-pressed={layers[i.key]}
          disabled={!onToggle}
          onClick={() => onToggle?.(i.key)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 text-xs font-medium backdrop-blur transition-opacity disabled:cursor-default",
            !layers[i.key] && "opacity-45",
          )}
        >
          {i.key === "route" ? (
            <span className="h-0.5 w-3.5 rounded-full" style={{ background: i.color }} />
          ) : i.key === "cities" ? (
            <span className="size-2 rounded-full border-[1.5px] bg-surface" style={{ borderColor: i.color }} />
          ) : i.key === "photos" ? (
            <Camera className="size-3.5" style={{ color: i.color }} />
          ) : (
            <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          )}
          {i.label}
        </button>
      ))}
      {layers.route &&
        modes.map((m) => {
          const meta = TRANSPORT_META[m];
          return (
            <span key={m} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 text-xs font-medium backdrop-blur">
              <svg width="18" height="6" aria-hidden className="shrink-0">
                <line x1="1" y1="3" x2="17" y2="3" stroke="var(--accent)" strokeWidth={Math.min(2.5, meta.arc.width)} strokeLinecap="round" strokeDasharray={meta.arc.dash ?? undefined} />
              </svg>
              <meta.icon className="size-3.5 text-accent" />
              {meta.label}
            </span>
          );
        })}
    </div>
  );
}
