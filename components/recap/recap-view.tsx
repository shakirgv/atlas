"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Clapperboard, Compass, Download, FileArchive, GalleryVertical, Loader2, Maximize2, Minimize2, Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, fontStack } from "@/lib/export-image";
import { slideSeconds, type RecapStory, type RecapYear } from "@/lib/recap";
import type { RecapSpeed } from "@/lib/prefs";
import { videoSupport } from "@/lib/video/encode";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/hooks/use-media-query";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { VideoExportProgress, type VideoExportState } from "@/components/common/video-export-progress";
import { createRecapRenderer, renderRecapVideo } from "./recap-export";
import { useRecapMap } from "./recap-map";
import { RecapSlideSvg, slideBackground, slidePhoto, slideSummary, type SlideFonts } from "./recap-slide";
import { useAccent } from "./use-accent";

/** A hold longer than this pauses instead of moving on. */
const HOLD_MS = 220;
const SWIPE_PX = 50;

function ToolButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label} side="bottom">
      <button type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={pressed} className="grid size-10 place-items-center rounded-full hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70 disabled:opacity-50">
        {children}
      </button>
    </Tooltip>
  );
}

/** The year chips: the same look as before, with a dot for Travelled (filled) or Planning (ring). */
function YearChips({ years, current }: { years: RecapYear[]; current: number }) {
  const t = useTranslations();
  if (!years.length) return null;
  return (
    <nav className="scrollbar-none flex max-w-[46vw] gap-1 overflow-x-auto" aria-label={t("recap.yearLabel")}>
      {years.map((y) => (
        <Link
          key={y.year}
          href={`/recap/${y.year}`}
          aria-current={current === y.year ? "page" : undefined}
          aria-label={`${y.year}, ${y.kind === "travelled" ? "Travelled" : "Planning"}`}
          title={y.kind === "travelled" ? t("recap.travelled") : t("recap.planning")}
          className={cn("num inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm", current === y.year ? "bg-white text-black" : "text-white/70 hover:text-white")}
        >
          <span aria-hidden className={cn("size-1.5 rounded-full", y.kind === "travelled" ? "bg-current" : "border border-current")} />
          {y.year}
        </Link>
      ))}
    </nav>
  );
}

/** Full-screen story: 9:16 frame, autoplay, hold or Space to pause, taps, arrows, swipes and exports. `embedded` keeps it inside its parent. */
export function RecapView({ story, years, speed = "normal", embedded, share }: { story: RecapStory; years: RecapYear[]; speed?: RecapSpeed; embedded?: boolean; share?: React.ReactNode }) {
  const tx = useTranslations();
  const router = useRouter();
  const reduce = useReducedMotion();
  const slides = story.slides;
  const last = slides.length - 1;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fonts, setFonts] = useState<SlideFonts>({ display: "serif", body: "sans-serif", flags: "sans-serif" });
  const [busy, setBusy] = useState<"one" | "all" | "video" | null>(null);
  const [video, setVideo] = useState<VideoExportState | null>(null);
  const [fallback, setFallback] = useState(false);
  const videoAbort = useRef<AbortController | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> | null; held: boolean } | null>(null);
  const slide = slides[index] ?? slides[0];
  const duration = slide ? slideSeconds(slide.key, speed) : 5;
  // Reduced motion: every slide is shown finished, and nothing moves on by itself.
  const stopped = reduce || paused || held || busy !== null || scrolling;
  const t = reduce ? Infinity : elapsed / 1000;
  const name = `atlas-recap-${story.year}`;
  const main = slide ? slidePhoto(slide) : null;
  const accent = useAccent(main);
  const map = useRecapMap(slide);

  useEffect(() => {
    const id = setTimeout(() => setFonts({ display: fontStack("--font-fraunces"), body: fontStack("--font-geist"), flags: `${fontStack("--font-flags")}, ${fontStack("--font-geist")}` }), 0);
    return () => clearTimeout(id);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      const next = Math.min(last, Math.max(0, i));
      setDirection(next >= index ? 1 : -1);
      setIndex(next);
      setElapsed(0);
    },
    [index, last],
  );

  // The clock: drives the animations and moves on when a slide's time is up. Stops at the end.
  useEffect(() => {
    if (stopped || !slide) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = now - prev;
      prev = now;
      setElapsed((e) => e + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stopped, slide]);

  useEffect(() => {
    if (elapsed < duration * 1000) return;
    if (index < last) {
      const id = setTimeout(() => goTo(index + 1), 0);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setPaused(true), 0);
    return () => clearTimeout(id);
  }, [elapsed, duration, index, last, goTo]);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    router.push("/");
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (scrolling || (e.target as HTMLElement | null)?.closest("input, textarea, [role=dialog]")) return;
      if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        if (index === last && elapsed >= duration * 1000) goTo(0);
        setPaused((p) => !p);
      } else if (e.key === "Escape" && !embedded && !document.fullscreenElement) close();
      else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, index, last, elapsed, duration, scrolling, embedded, close]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void shell.current?.requestFullscreen?.().catch(() => toast.error(tx("recap.fullscreenUnavailable")));
  };

  // Tap the left third to go back, the rest to go on; hold to pause; swipe sideways on a phone.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = { x: e.clientX, y: e.clientY, timer: null as ReturnType<typeof setTimeout> | null, held: false };
    p.timer = setTimeout(() => {
      p.held = true;
      setHeld(true);
    }, HOLD_MS);
    press.current = p;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    if (p.held) {
      setHeld(false);
      return;
    }
    const dx = e.clientX - p.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - p.y)) return goTo(index + (dx < 0 ? 1 : -1));
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    goTo(index + (e.clientX - box.left < box.width / 3 ? -1 : 1));
  };
  const onPointerCancel = () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };

  useEffect(() => () => videoAbort.current?.abort(), []);

  const downloadOne = async () => {
    if (!slide) return;
    setBusy("one");
    let r: Awaited<ReturnType<typeof createRecapRenderer>> | null = null;
    try {
      r = await createRecapRenderer({ ...story, slides: [slide] }, fonts);
      downloadBlob(await r.png(0), `${name}-${String(index + 1).padStart(2, "0")}-${slide.key}.png`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("recap.exportSlideFailed"));
    } finally {
      r?.dispose();
      setBusy(null);
    }
  };

  const downloadAll = async () => {
    setBusy("all");
    let r: Awaited<ReturnType<typeof createRecapRenderer>> | null = null;
    try {
      r = await createRecapRenderer(story, fonts);
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 0; i < slides.length; i++) zip.file(`${name}-${String(i + 1).padStart(2, "0")}-${slides[i]!.key}.png`, await r.png(i), { compression: "STORE" });
      downloadBlob(await zip.generateAsync({ type: "blob" }), `${name}.zip`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("recap.exportSlidesFailed"));
    } finally {
      r?.dispose();
      setBusy(null);
    }
  };

  const downloadVideo = async () => {
    const ac = new AbortController();
    videoAbort.current = ac;
    setBusy("video");
    setVideo({ phase: "preparing", label: tx("recap.preparing"), fraction: 0 });
    let r: Awaited<ReturnType<typeof createRecapRenderer>> | null = null;
    try {
      const support = await videoSupport();
      if (!support) throw new Error(tx("recap.videoUnsupported"));
      setFallback(support.mode === "recorder");
      r = await createRecapRenderer(story, fonts, ac.signal, (fraction) => setVideo({ phase: "preparing", label: tx("recap.preparing"), fraction }));
      const out = await renderRecapVideo(r, story, ac.signal, (p) => setVideo({ phase: "rendering", ...p }));
      downloadBlob(out.blob, `${name}.${out.ext}`);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(e instanceof Error ? e.message : tx("recap.videoFailed"));
    } finally {
      r?.dispose();
      videoAbort.current = null;
      setVideo(null);
      setBusy(null);
    }
  };

  const summary = useMemo(() => (slide ? slideSummary(slide, story) : ""), [slide, story]);
  const frame = embedded ? "relative h-[820px] overflow-hidden rounded-2xl" : "fixed inset-0 z-50";

  const topBar = (
    <div className="relative z-20 flex items-center justify-between gap-2 p-3">
      <div className="flex min-w-0 items-center gap-1">
        {!embedded && (
          <Tooltip content={tx("recap.closeEsc")} side="bottom">
            <Link href="/" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/10" aria-label={tx("recap.close")}>
              <X className="size-5" />
            </Link>
          </Tooltip>
        )}
        <YearChips years={years} current={story.year} />
      </div>
      {slide && (
        <div className="flex shrink-0 items-center gap-0.5">
          {share}
          <ToolButton label={scrolling ? tx("recap.storyView") : tx("recap.scrollView")} onClick={() => setScrolling((s) => !s)} pressed={scrolling}>
            {scrolling ? <Play className="size-5" /> : <GalleryVertical className="size-5" />}
          </ToolButton>
          {!scrolling && (
            <ToolButton label={tx("recap.downloadSlide")} onClick={downloadOne} disabled={busy !== null}>
              {busy === "one" ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />}
            </ToolButton>
          )}
          <ToolButton label={tx("recap.downloadAllSlides")} onClick={downloadAll} disabled={busy !== null}>
            {busy === "all" ? <Loader2 className="size-5 animate-spin" /> : <FileArchive className="size-5" />}
          </ToolButton>
          <ToolButton label={tx("recap.downloadVideo")} onClick={downloadVideo} disabled={busy !== null}>
            {busy === "video" ? <Loader2 className="size-5 animate-spin" /> : <Clapperboard className="size-5" />}
          </ToolButton>
          {!embedded && (
            <ToolButton label={fullscreen ? tx("recap.exitFullscreen") : tx("recap.present")} onClick={toggleFullscreen} pressed={fullscreen}>
              {fullscreen ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
            </ToolButton>
          )}
        </div>
      )}
    </div>
  );

  if (!slide) {
    return (
      <div ref={shell} className={cn(frame, "flex flex-col bg-[#07090D] text-white")} data-testid="recap">
        {topBar}
        <div className="mx-auto max-w-xl flex-1 px-4 py-16">
          <EmptyState
            icon={Compass}
            title={tx("recap.emptyTitle", { year: story.year })}
            description={tx("recap.emptyDescription")}
            action={
              <Button variant="secondary" asChild>
                <Link href="/">{tx("recap.backToDashboard")}</Link>
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div ref={shell} className={cn(frame, "flex flex-col overflow-hidden bg-[#07090D] text-white")} data-testid="recap">
      {/* The empty sides on a wide screen: the slide's own picture or colour, blurred and darkened. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 transition-[background-color] duration-700" style={{ backgroundColor: slideBackground(slide.key) }}>
        {main && !scrolling && <div className="absolute inset-[-10%] scale-110 bg-cover bg-center opacity-60 blur-3xl brightness-[0.45] saturate-150 transition-opacity duration-700" style={{ backgroundImage: `url("${main}")` }} />}
        <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 40%, ${accent}26 0%, transparent 60%), linear-gradient(to bottom, rgba(7,9,13,.55), rgba(7,9,13,.85))` }} />
      </div>

      {topBar}

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {tx("recap.srSlide", { number: index + 1, total: slides.length, summary })}
      </p>

      {scrolling ? (
        <div className="relative z-10 flex-1 overflow-y-auto px-3 pb-8" data-testid="recap-scroll">
          <div className="mx-auto flex max-w-md flex-col gap-4">
            {slides.map((s, i) => (
              <ScrollSlide key={`${s.key}-${i}`} slide={s} story={story} fonts={fonts} speed={speed} />
            ))}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-2 pb-3 sm:pb-6">
          <div className="relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-[28px] shadow-[0_30px_80px_rgba(0,0,0,.55)] ring-1 ring-white/10">
            {/* Progress: one bar per slide; click one to jump there. */}
            <div className="absolute inset-x-0 top-0 z-20 flex gap-1 bg-gradient-to-b from-black/50 to-transparent px-3 pb-6 pt-3" role="group" aria-label={tx("recap.slideOf", { number: index + 1, total: slides.length })}>
              {slides.map((s, i) => {
                const fill = i < index ? 1 : i > index ? 0 : reduce ? 1 : Math.min(1, elapsed / (duration * 1000));
                return (
                  <button key={`${s.key}-${i}`} type="button" onClick={() => goTo(i)} className="group flex h-4 flex-1 items-center" aria-label={tx("recap.goToSlide", { number: i + 1 })} aria-current={i === index ? "step" : undefined}>
                    <span className="block h-1 w-full overflow-hidden rounded-full bg-white/30 group-hover:bg-white/45">
                      <span className="block h-full rounded-full bg-white" style={{ width: `${fill * 100}%` }} />
                    </span>
                  </button>
                );
              })}
            </div>
            {(paused || held) && !reduce && (
              <div className="pointer-events-none absolute left-1/2 top-9 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-medium backdrop-blur" role="status">
                <Pause className="size-3" /> {tx("recap.paused")}
              </div>
            )}
            <div className="absolute inset-0 touch-pan-y select-none" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onPointerLeave={onPointerCancel} onContextMenu={(e) => e.preventDefault()}>
              <AnimatePresence initial={false} custom={direction}>
                <motion.div
                  key={`${slide.key}-${index}`}
                  className="absolute inset-0"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, x: `${direction * 12}%` }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: `${direction * -12}%` }}
                  transition={{ duration: reduce ? 0.15 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <RecapSlideSvg slide={slide} story={story} t={t} duration={duration} fonts={fonts} accent={accent} assets={{ img: (u) => u ?? null, map }} label={summary} className="size-full" />
                </motion.div>
              </AnimatePresence>
            </div>
            {reduce && (
              <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => goTo(index - 1)} disabled={index === 0}>
                  {tx("recap.previousSlide")}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => goTo(index + 1)} disabled={index === last}>
                  {tx("recap.nextSlide")}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {video && <VideoExportProgress state={video} fallback={fallback} onCancel={() => videoAbort.current?.abort()} className="absolute inset-x-4 bottom-6 z-30 mx-auto max-w-md" />}
    </div>
  );
}

/** A finished slide in the scroll view, with its own map and accent. */
function ScrollSlide({ slide, story, fonts, speed }: { slide: RecapStory["slides"][number]; story: RecapStory; fonts: SlideFonts; speed: RecapSpeed }) {
  const map = useRecapMap(slide);
  const accent = useAccent(slidePhoto(slide));
  return <RecapSlideSvg slide={slide} story={story} t={Infinity} duration={slideSeconds(slide.key, speed)} fonts={fonts} accent={accent} assets={{ img: (u) => u ?? null, map }} label={slideSummary(slide, story)} className="w-full rounded-2xl" />;
}
