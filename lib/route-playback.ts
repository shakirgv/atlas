/**
 * Route playback as a pure timeline: time in, camera + moving icon + what is drawn + the city card out.
 * The live map ("Play route") and the video export both render frames from here, so they always agree.
 * Nothing touches the DOM or the map; it runs in tests.
 */
import { legCoordinates } from "@/lib/globe-map";
import { distanceKm } from "@/lib/geo";
import { transportMeta } from "@/lib/transport";
import { stayText, type TripLeg } from "@/lib/trip-legs";

export type PlayStop = { lat: number; lng: number; name: string; label: string; home: boolean };
export type PlayLeg = { from: number; to: number; mode: string | null; ghost: boolean; coords: [number, number][]; cum: number[]; km: number };

type Segment = { kind: "hold"; stop: number; t0: number; t1: number } | { kind: "move"; leg: number; t0: number; t1: number };

export type Playback = { stops: PlayStop[]; legs: PlayLeg[]; segments: Segment[]; duration: number };

/** Seconds at 1x. */
export const HOLD_SECONDS = 1.2;
const INTRO_SECONDS = 1;
const MIN_LEG_SECONDS = 1.4;
const MAX_LEG_SECONDS = 4.5;
/** How close the camera sits at a city (MapLibre zoom). */
export const CITY_VIEW_ZOOM = 5;
const MIN_ZOOM = 1.2;
const CARD_FADE = 0.18;

/** A leg's travel time on screen: longer legs take longer, but not in proportion. */
export const legSeconds = (km: number) => Math.min(MAX_LEG_SECONDS, Math.max(MIN_LEG_SECONDS, MIN_LEG_SECONDS + 0.75 * Math.log2(1 + km / 250)));

function cumulative(coords: [number, number][]) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1]! + distanceKm({ lng: coords[i - 1]![0], lat: coords[i - 1]![1] }, { lng: coords[i]![0], lat: coords[i]![1] }));
  return cum;
}

/** The playback of one trip, from its legs (home → cities → home). Legs without coordinates are skipped. */
export function buildPlayback(legs: TripLeg[]): Playback {
  const stops: PlayStop[] = [];
  const playLegs: PlayLeg[] = [];
  const has = (e: TripLeg["from"]) => e.lat != null && e.lng != null;
  const stopOf = (e: TripLeg["from"]): PlayStop => ({ lat: e.lat!, lng: e.lng!, name: e.name, label: e.home ? "" : stayText(e), home: Boolean(e.home) });
  for (const l of legs) {
    if (!has(l.from) || !has(l.to)) continue;
    if (!stops.length) stops.push(stopOf(l.from));
    const from = stops.length - 1;
    stops.push(stopOf(l.to));
    const gc = transportMeta(l.mode).arc.greatCircle || !l.mode;
    const coords = legCoordinates({ lat: l.from.lat!, lng: l.from.lng! }, { lat: l.to.lat!, lng: l.to.lng! }, gc, 64);
    // Straight ground legs get points along them too, so the line can be drawn a bit at a time.
    const dense = coords.length > 2 ? coords : Array.from({ length: 17 }, (_, i) => [coords[0]![0] + ((coords[1]![0] - coords[0]![0]) * i) / 16, coords[0]![1] + ((coords[1]![1] - coords[0]![1]) * i) / 16] as [number, number]);
    const cum = cumulative(dense);
    playLegs.push({ from, to: from + 1, mode: l.mode, ghost: l.isReturn && !l.booking, coords: dense, cum, km: cum.at(-1) ?? 0 });
  }
  const segments: Segment[] = [];
  let t = 0;
  if (stops.length) {
    segments.push({ kind: "hold", stop: 0, t0: t, t1: (t += INTRO_SECONDS) });
    playLegs.forEach((l, i) => {
      segments.push({ kind: "move", leg: i, t0: t, t1: (t += legSeconds(l.km)) });
      segments.push({ kind: "hold", stop: l.to, t0: t, t1: (t += HOLD_SECONDS) });
    });
  }
  return { stops, legs: playLegs, segments, duration: t };
}

export type Frame = {
  camera: { center: [number, number]; zoom: number };
  /** The moving plane/train/car, with its heading in degrees clockwise from north. */
  icon: { lng: number; lat: number; bearing: number; mode: string | null } | null;
  /** How much of each leg is drawn, 0–1. */
  drawn: number[];
  /** The city the camera rests on, with its card fading in and out. */
  card: { stop: number; name: string; label: string; home: boolean; opacity: number } | null;
  /** The last stop reached. */
  reached: number;
  done: boolean;
};

const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A point a fraction of the way along a leg (by distance), with its heading. */
export function alongLeg(leg: PlayLeg, f: number): { lng: number; lat: number; bearing: number } {
  const target = clamp(f, 0, 1) * leg.km;
  let i = 1;
  while (i < leg.cum.length - 1 && leg.cum[i]! < target) i++;
  const a = leg.coords[i - 1]!;
  const b = leg.coords[i]!;
  const span = leg.cum[i]! - leg.cum[i - 1]!;
  const k = span > 0 ? (target - leg.cum[i - 1]!) / span : 0;
  return { lng: a[0] + (b[0] - a[0]) * k, lat: a[1] + (b[1] - a[1]) * k, bearing: heading(a, b) };
}

function heading(a: [number, number], b: [number, number]) {
  const toRad = Math.PI / 180;
  const [l1, p1, l2, p2] = [a[0] * toRad, a[1] * toRad, b[0] * toRad, b[1] * toRad];
  const y = Math.sin(l2 - l1) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l2 - l1);
  return ((Math.atan2(y, x) / toRad) % 360 + 360) % 360;
}

/**
 * The zoom that fits a leg of `km` across about 60% of the view's shorter side (`viewPx` CSS pixels),
 * capped at the city zoom: the camera pulls back for long legs and stays close for short hops.
 */
export function legZoom(km: number, viewPx: number) {
  const fit = Math.log2((viewPx * 0.6 * 40_075) / (512 * Math.max(km, 1)));
  return clamp(fit, MIN_ZOOM, CITY_VIEW_ZOOM);
}

/** The frame at `t` seconds (1x time). `viewPx` is the shorter side of the map in CSS pixels. */
export function frameAt(p: Playback, t: number, viewPx = 600): Frame {
  if (!p.stops.length) return { camera: { center: [15, 25], zoom: MIN_ZOOM }, icon: null, drawn: [], card: null, reached: 0, done: true };
  const time = clamp(t, 0, p.duration);
  const seg = p.segments.find((s) => time >= s.t0 && time < s.t1) ?? p.segments.at(-1)!;
  const drawn = p.legs.map((_, i) => (seg.kind === "move" ? (i < seg.leg ? 1 : i === seg.leg ? ease((time - seg.t0) / (seg.t1 - seg.t0)) : 0) : i < seg.stop ? 1 : 0));
  if (seg.kind === "hold") {
    const s = p.stops[seg.stop]!;
    const len = seg.t1 - seg.t0;
    const fadeIn = clamp((time - seg.t0) / CARD_FADE, 0, 1);
    // The last card stays up once the route is done.
    const last = seg === p.segments.at(-1);
    const fadeOut = last ? 1 : clamp((seg.t1 - time) / CARD_FADE, 0, 1);
    return {
      camera: { center: [s.lng, s.lat], zoom: CITY_VIEW_ZOOM },
      icon: null,
      drawn,
      card: { stop: seg.stop, name: s.name, label: s.label, home: s.home, opacity: len > 0 ? Math.min(fadeIn, fadeOut) : 1 },
      reached: seg.stop,
      done: time >= p.duration,
    };
  }
  const leg = p.legs[seg.leg]!;
  const u = (time - seg.t0) / (seg.t1 - seg.t0);
  const at = alongLeg(leg, ease(u));
  const low = legZoom(leg.km, viewPx);
  return {
    camera: { center: [at.lng, at.lat], zoom: CITY_VIEW_ZOOM - (CITY_VIEW_ZOOM - low) * Math.sin(Math.PI * u) },
    icon: { ...at, mode: leg.mode },
    drawn,
    card: null,
    reached: leg.from,
    done: false,
  };
}

/** For reduced motion: one still frame per stop, the route drawn up to it, with its card. */
export function stepTimes(p: Playback): number[] {
  return p.segments.filter((s) => s.kind === "hold").map((s) => (s.t0 + s.t1) / 2);
}

/** The drawn part of the route as line coordinates, one list per leg that has started. */
export function drawnLines(p: Playback, drawn: number[]): { coords: [number, number][]; mode: string | null; ghost: boolean }[] {
  const out: { coords: [number, number][]; mode: string | null; ghost: boolean }[] = [];
  p.legs.forEach((leg, i) => {
    const f = drawn[i] ?? 0;
    if (f <= 0) return;
    if (f >= 1) return void out.push({ coords: leg.coords, mode: leg.mode, ghost: leg.ghost });
    const target = f * leg.km;
    const coords: [number, number][] = [];
    for (let j = 0; j < leg.coords.length && leg.cum[j]! <= target; j++) coords.push(leg.coords[j]!);
    const tip = alongLeg(leg, f);
    coords.push([tip.lng, tip.lat]);
    if (coords.length >= 2) out.push({ coords, mode: leg.mode, ghost: leg.ghost });
  });
  return out;
}

/** 1x seconds that make the whole route last `seconds`: the video export's length. */
export const speedForLength = (p: Playback, seconds: number) => (p.duration > 0 ? p.duration / seconds : 1);
