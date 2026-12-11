"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob } from "@/lib/export-image";
import { fmtDate, fmtRange } from "@/lib/dates";
import { drawRouteMap, NIGHT_PALETTE, routePoints, routeProjection } from "@/lib/route-map";
import { cameraFor } from "@/lib/map-camera";
import { FILL_OPACITY } from "@/lib/status-palette";
import { mapSnapshot } from "@/components/map/map-snapshot";
import { tomtomCaption } from "@/components/map/maplibre";
import { encodeVideo, preloadImages, videoSupport } from "@/lib/video/encode";
import { easeInOutCubic, slideshowAt } from "@/lib/video/timeline";
import { pickVideoSlides, VIDEO_INTRO, VIDEO_MAX_SECONDS, VIDEO_OUTRO, VIDEO_SHAPES, type VideoShape } from "@/lib/memory-video";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { VideoExportProgress, type VideoExportState } from "@/components/common/video-export-progress";
import { useWorkspace } from "@/components/shell/workspace";
import { SLIDE_SECONDS, type SlideItem } from "./memory-slideshow";

const FADE = 0.8;

/** Draws an image to fill the frame (cover), pushed in by `zoom` and panned by (px, py) of the spare room. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, zoom: number, px: number, py: number, alpha: number) {
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight) * zoom;
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (W - w) / 2 + ((w - W) / 2) * px, (H - h) / 2 + ((h - H) / 2) * py, w, h);
  ctx.globalAlpha = 1;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

/**
 * "Export video": the slideshow rendered frame by frame to MP4 (WebM where only MediaRecorder works), with
 * the trip title as intro and the route map as outro. Length is photos × seconds, capped at 60 s.
 */
export function SlideshowVideoDialog({ slides, title, tripId, onOpenChange }: { slides: SlideItem[]; title: string; tripId: string | null; onOpenChange: (o: boolean) => void }) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [shape, setShape] = useState<VideoShape>("9:16");
  const [seconds, setSeconds] = useState<number>(4);
  const [state, setState] = useState<VideoExportState | null>(null);
  const [fallback, setFallback] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const picked = useMemo(() => pickVideoSlides(slides, seconds), [slides, seconds]);
  const length = VIDEO_INTRO + picked.length * seconds + VIDEO_OUTRO;
  const trip = ws.trips.find((t) => t.id === tripId);
  const countries = ws.countries.filter((c) => c.trip_id === tripId);
  const points = routePoints(countries, ws.cities.filter((c) => countries.some((x) => x.id === c.trip_country_id)));
  const codes = countries.map((c) => c.country_code);
  const subtitle = trip?.start_date ? fmtRange(trip.start_date, trip.end_date) : picked.length ? fmtRange(picked[0]!.date, picked.at(-1)!.date) : "";

  const run = async () => {
    const ac = new AbortController();
    abort.current = ac;
    const { width: W, height: H } = VIDEO_SHAPES[shape];
    setState({ phase: "preparing", label: tx("memories.video.loading"), fraction: 0 });
    try {
      const support = await videoSupport(W, H);
      if (!support) throw new Error(tx("memories.video.unsupported"));
      setFallback(support.mode === "recorder");
      const images = await preloadImages(picked.map((s) => s.url), ac.signal);
      // The outro's TomTom map, drawn once for the route's framing.
      const mapUrl = await mapSnapshot({ width: W, height: H, pixelRatio: 1, ...cameraFor(routeProjection(W, H, points), { x: 0, y: 0, w: W, h: H }), theme: "dark", fills: Object.fromEntries(codes.map((c) => [c, NIGHT_PALETTE.visited])), fillOpacity: FILL_OPACITY });
      const caption = await tomtomCaption();
      const mapImage = mapUrl ? (await preloadImages([mapUrl], ac.signal))[0] ?? null : null;
      const n = images.length;
      const unit = Math.min(W, H) / 1080;
      const out = await encodeVideo({
        width: W,
        height: H,
        seconds: length,
        signal: ac.signal,
        onProgress: (e) => setState({ phase: "rendering", ...e }),
        renderFrame: (ctx, t) => {
          ctx.fillStyle = "#07090D";
          ctx.fillRect(0, 0, W, H);
          ctx.textAlign = "center";
          ctx.textBaseline = "alphabetic";
          if (t < VIDEO_INTRO) {
            // Intro: the trip title over the first photo, darkened.
            if (images[0]) drawCover(ctx, images[0], W, H, 1.1 - 0.05 * (t / VIDEO_INTRO), 0, 0, 0.45);
            const a = Math.min(1, t / 0.6, (VIDEO_INTRO - t) / 0.4 + 0.2);
            ctx.globalAlpha = Math.max(0, a);
            ctx.fillStyle = "#fff";
            ctx.font = `700 ${Math.round(84 * unit)}px system-ui, sans-serif`;
            ctx.fillText(fitText(ctx, title, W * 0.86), W / 2, H / 2);
            ctx.font = `500 ${Math.round(38 * unit)}px system-ui, sans-serif`;
            ctx.fillStyle = "rgba(255,255,255,0.8)";
            if (subtitle) ctx.fillText(subtitle, W / 2, H / 2 + 64 * unit);
            ctx.globalAlpha = 1;
            return;
          }
          const tp = t - VIDEO_INTRO;
          if (tp < n * seconds) {
            const f = slideshowAt(tp, n, seconds, FADE);
            const local = (tp - f.index * seconds) / seconds;
            const pan = (i: number, u: number) => {
              const dir = [[-1, -0.6], [1, 0.5], [0.8, -0.8], [-0.7, 0.7]][i % 4]!;
              const e = easeInOutCubic(u);
              return [dir[0]! * (e - 0.5), dir[1]! * (e - 0.5)] as const;
            };
            const [px, py] = pan(f.index, local);
            drawCover(ctx, images[f.index]!, W, H, 1.04 + 0.1 * easeInOutCubic(local), px, py, 1);
            if (f.next !== null) {
              const [nx, ny] = pan(f.next, 0);
              drawCover(ctx, images[f.next]!, W, H, 1.04, nx, ny, f.mix);
            }
            const s = picked[f.mix > 0.5 && f.next !== null ? f.next : f.index]!;
            const grad = ctx.createLinearGradient(0, H * 0.62, 0, H);
            grad.addColorStop(0, "rgba(0,0,0,0)");
            grad.addColorStop(1, "rgba(0,0,0,0.7)");
            ctx.fillStyle = grad;
            ctx.fillRect(0, H * 0.62, W, H * 0.38);
            ctx.textAlign = "left";
            const x = 64 * unit;
            ctx.fillStyle = "#fff";
            if (s.caption) {
              ctx.font = `700 ${Math.round(52 * unit)}px system-ui, sans-serif`;
              ctx.fillText(fitText(ctx, s.caption, W - 2 * x), x, H - 130 * unit);
            }
            ctx.font = `500 ${Math.round(34 * unit)}px system-ui, sans-serif`;
            ctx.fillStyle = "rgba(255,255,255,0.85)";
            ctx.fillText([s.city, fmtDate(s.date, "d MMMM yyyy")].filter(Boolean).join(" · "), x, H - 72 * unit);
            return;
          }
          // Outro: the route drawn across the map, then the title.
          const to = t - VIDEO_INTRO - n * seconds;
          drawRouteMap(ctx, W, H, points, mapImage, NIGHT_PALETTE, easeInOutCubic(Math.min(1, to / 2)), caption);
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(7,9,13,0.55)";
          ctx.fillRect(0, 0, W, 150 * unit);
          ctx.fillStyle = "#fff";
          ctx.font = `700 ${Math.round(56 * unit)}px system-ui, sans-serif`;
          ctx.fillText(fitText(ctx, title, W * 0.9), W / 2, 96 * unit);
        },
      });
      downloadBlob(out.blob, `${title.replace(/[^\p{L}\p{N}]+/gu, "-") || "memories"}-${shape.replace(":", "x")}.${out.ext}`);
      toast.success(tx("memories.video.saved"));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(e instanceof Error && e.name !== "SecurityError" ? e.message : tx("memories.video.failed"));
    } finally {
      abort.current = null;
      setState(null);
    }
  };

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => {
        if (!o) abort.current?.abort();
        onOpenChange(o);
      }}
      title={tx("memories.menu.exportVideo")}
      description={tx("memories.video.description")}
      className="max-w-md"
    >
      <div className="flex flex-col gap-4 pb-2">
        <Field label={tx("memories.video.shape")}>
          <Segmented value={shape} onChange={setShape} options={(Object.keys(VIDEO_SHAPES) as VideoShape[]).map((k) => ({ value: k, label: `${k} · ${VIDEO_SHAPES[k].hint}` }))} />
        </Field>
        <Field label={tx("memories.slideshow.secondsPerPhoto")}>
          <Segmented value={String(seconds)} onChange={(v) => setSeconds(Number(v))} options={SLIDE_SECONDS.map((n) => ({ value: String(n), label: `${n} s` }))} />
        </Field>
        <p className="num text-sm text-muted">
          {tr("memories.video.summary", { shown: picked.length, total: slides.length, seconds: Math.round(length) })}{picked.length < slides.length ? ` ${tr("memories.video.capped", { max: VIDEO_MAX_SECONDS })}` : ""}
        </p>
        {state ? (
          <VideoExportProgress state={state} fallback={fallback} onCancel={() => abort.current?.abort()} />
        ) : (
          <Button onClick={run} disabled={!picked.length}>
            <Clapperboard /> {tx("memories.menu.exportVideo")}
          </Button>
        )}
      </div>
    </ResponsiveDialog>
  );
}
