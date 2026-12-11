"use client";
import { useTranslations } from "next-intl";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Marker, type GeoJSONSource } from "maplibre-gl";
import type { FeatureCollection, LineString } from "geojson";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from "lucide-react";
import type { MapTrip } from "@/lib/map-trips";
import { buildPlayback, drawnLines, frameAt, stepTimes, type Frame, type Playback } from "@/lib/route-playback";
import { transportMeta } from "@/lib/transport";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import { Segmented } from "@/components/ui/misc";
import type { MapLibreMap } from "./maplibre";

const SOURCE = "atlas-play";
const CASING = "atlas-play-casing";
const LINE = "atlas-play-line";
const SPEEDS = ["0.5", "1", "2"] as const;

/** The drawn part of the route as GeoJSON. */
export function playGeoJson(p: Playback, f: Frame): FeatureCollection<LineString, { ghost: boolean }> {
  return { type: "FeatureCollection", features: drawnLines(p, f.drawn).map((l) => ({ type: "Feature", properties: { ghost: l.ghost }, geometry: { type: "LineString", coordinates: l.coords } })) };
}

/** Adds the line the playback draws behind the moving icon (again after a style swap). */
export function ensurePlayLayers(map: MapLibreMap, colors: { accent: string; casing: string }) {
  if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  if (!map.getLayer(CASING)) map.addLayer({ id: CASING, type: "line", source: SOURCE, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": colors.casing, "line-width": 6, "line-opacity": 0.85 } });
  if (!map.getLayer(LINE))
    map.addLayer({ id: LINE, type: "line", source: SOURCE, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": colors.accent, "line-width": 3.2, "line-opacity": ["case", ["get", "ghost"], 0.45, 1] } });
}

export function setPlayData(map: MapLibreMap, data: FeatureCollection) {
  (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
}

function removePlayLayers(map: MapLibreMap) {
  if (!map.getStyle()) return;
  for (const id of [LINE, CASING]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}

const cssColor = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** The lucide plane points to the upper right; ground vehicles face the viewer and don't turn. */
export const iconRotation = (mode: string | null, bearing: number) => (mode === "flight" || !mode ? bearing - 45 : 0);

/** The moving icon: a round badge with the transport's icon. */
export function PlayIcon({ mode }: { mode: string | null }) {
  const meta = transportMeta(mode ?? "flight");
  return (
    <span className="grid size-8 place-items-center rounded-full border-2 border-surface bg-accent text-white shadow-[0_4px_14px_rgb(0_0_0/0.35)]">
      <meta.icon className="size-4" strokeWidth={2.2} data-play-icon />
    </span>
  );
}

/** The card shown while the camera rests on a city. */
export function PlayCard({ card }: { card: NonNullable<Frame["card"]> }) {
  const t = useTranslations();
  return (
    <div className="rounded-2xl border border-border bg-surface/95 px-4 py-2.5 text-center shadow-lift backdrop-blur">
      <p className="font-display text-lg font-semibold leading-tight">{card.name}</p>
      {card.label ? <p className="num text-xs text-muted">{card.label}</p> : <p className="text-xs text-muted">{card.home ? t("nav.home") : ""}</p>}
    </div>
  );
}

/**
 * "Play route" on the live map: the camera flies city to city, an icon travels each leg and the line draws
 * behind it, pausing at each city with a card. With reduced motion it is a still step-through instead.
 */
export function RoutePlayer({ map, trip, onClose }: { map: MapLibreMap; trip: MapTrip; onClose: () => void }) {
  const tx = useTranslations();
  const reduce = useReducedMotion();
  const playback = useMemo(() => buildPlayback(trip.legs), [trip.legs]);
  const steps = useMemo(() => stepTimes(playback), [playback]);
  const [playing, setPlaying] = useState(!reduce);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("1");
  const [step, setStep] = useState(0);
  const [card, setCard] = useState<Frame["card"]>(null);
  const marker = useRef<Marker | null>(null);
  /** The transport drawn in the moving icon; it is redrawn only when the leg's transport changes. */
  const iconMode = useRef<string | null | undefined>(undefined);
  const cardBox = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const time = useRef(0);

  // Layers and the icon marker live as long as the player.
  useEffect(() => {
    const colors = () => ({ accent: cssColor("--accent", "#e8532f"), casing: cssColor("--surface", "#ffffff") });
    ensurePlayLayers(map, colors());
    const onStyle = () => ensurePlayLayers(map, colors());
    map.on("style.load", onStyle);
    const el = document.createElement("div");
    el.className = "atlas-play-icon pointer-events-none";
    marker.current = new Marker({ element: el, anchor: "center" }).setLngLat([0, 0]);
    iconMode.current = undefined;
    return () => {
      map.off("style.load", onStyle);
      marker.current?.remove();
      marker.current = null;
      removePlayLayers(map);
    };
  }, [map]);

  const render = useCallback(
    (t: number) => {
      const box = map.getContainer();
      const f = frameAt(playback, t, Math.min(box.clientWidth, box.clientHeight));
      map.jumpTo({ center: f.camera.center, zoom: f.camera.zoom });
      setPlayData(map, playGeoJson(playback, f));
      const mk = marker.current;
      if (mk) {
        if (f.icon) {
          mk.setLngLat([f.icon.lng, f.icon.lat]);
          if (!mk.getElement().isConnected) mk.addTo(map);
          if (iconMode.current !== f.icon.mode) {
            iconMode.current = f.icon.mode;
            mk.getElement().innerHTML = renderToStaticMarkup(createElement(PlayIcon, { mode: f.icon.mode }));
          }
          const svg = mk.getElement().querySelector<SVGElement>("[data-play-icon]");
          if (svg) svg.style.transform = `rotate(${iconRotation(f.icon.mode, f.icon.bearing)}deg)`;
        } else mk.remove();
      }
      // React only hears about changes of leg or city; the rest is set straight on the elements.
      setCard((c) => (f.card?.stop === c?.stop ? c : f.card));
      if (cardBox.current) cardBox.current.style.opacity = String(f.card?.opacity ?? 0);
      if (bar.current) bar.current.style.width = `${playback.duration ? (t / playback.duration) * 100 : 0}%`;
      return f;
    },
    [map, playback],
  );

  // Playing: time runs at the chosen speed until the route is done.
  useEffect(() => {
    if (!playing || reduce) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      time.current = Math.min(playback.duration, time.current + ((now - last) / 1000) * Number(speed));
      last = now;
      const f = render(time.current);
      if (f.done) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Grabbing the map pauses the show.
    const stop = () => setPlaying(false);
    map.on("dragstart", stop);
    map.on("wheel", stop);
    return () => {
      cancelAnimationFrame(raf);
      map.off("dragstart", stop);
      map.off("wheel", stop);
    };
  }, [playing, reduce, speed, playback, render, map]);

  // Reduced motion: one still frame per city.
  useEffect(() => {
    if (!reduce || !steps.length) return;
    time.current = steps[Math.min(step, steps.length - 1)]!;
    render(time.current);
  }, [reduce, step, steps, render]);

  const restart = () => {
    time.current = 0;
    render(0);
    setPlaying(true);
  };
  const toggle = () => {
    if (time.current >= playback.duration) return restart();
    setPlaying((p) => !p);
  };

  return (
    <>
      <div ref={cardBox} className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-[calc(100%+22px)] transition-none" aria-live="polite">
        {card && <PlayCard card={card} />}
      </div>
      <div className="absolute inset-x-3 bottom-24 z-20 mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-border bg-surface/95 p-2 shadow-lift backdrop-blur lg:bottom-6" role="group" aria-label={tx("map.player.playing", { trip: trip.title })} data-testid="route-player">
        {reduce ? (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className="grid size-9 place-items-center rounded-full hover:bg-ink/5 disabled:opacity-40" aria-label={tx("map.player.previousCity")}>
              <ChevronLeft className="size-4" />
            </button>
            <p className="min-w-0 flex-1 truncate text-center text-sm">
              <span className="num text-muted">
                {Math.min(step, steps.length - 1) + 1} / {steps.length}
              </span>{" "}
              <b className="font-medium">{card?.name ?? ""}</b>
            </p>
            <button type="button" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))} disabled={step >= steps.length - 1} className="grid size-9 place-items-center rounded-full hover:bg-ink/5 disabled:opacity-40" aria-label={tx("map.player.nextCity")}>
              <ChevronRight className="size-4" />
            </button>
            <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-ink/5" aria-label={tx("map.stopPlaying")}>
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={toggle} className="grid size-9 place-items-center rounded-full bg-ink text-bg hover:opacity-90" aria-label={playing ? tx("common.pause") : tx("common.play")}>
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
              </button>
              <button type="button" onClick={restart} className="grid size-9 place-items-center rounded-full hover:bg-ink/5" aria-label={tx("common.restart")}>
                <RotateCcw className="size-4" />
              </button>
              <Segmented size="sm" className="ml-1" value={speed} onChange={setSpeed} options={SPEEDS.map((s) => ({ value: s, label: `${s}x` }))} />
              <span className="min-w-0 flex-1 truncate px-1 text-right text-xs text-muted">{trip.title}</span>
              <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-ink/5" aria-label={tx("map.stopPlaying")}>
                <X className="size-4" />
              </button>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-ink/10" aria-hidden>
              <div ref={bar} className={cn("h-full rounded-full bg-accent")} style={{ width: 0 }} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
