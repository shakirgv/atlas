"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/input";

export type SlideItem = { id: string; url: string; width: number | null; height: number | null; caption: string | null; city: string | null; date: string };

export const SLIDE_SECONDS = [3, 4, 5, 6, 8] as const;
/** Four slow pans, used in turn, so neighbouring photos never move the same way. */
const KEN_BURNS = ["kb-a", "kb-b", "kb-c", "kb-d"];
const FADE_MS = 900;

/**
 * Full-screen slideshow of the trip's (or the filtered) photos: Ken Burns pan and zoom, a cross-fade,
 * caption, city and date, 4 s a photo by default, looping. Space plays and pauses, arrows step, Esc closes.
 */
export function MemorySlideshow({ slides, onClose, start = 0 }: { slides: SlideItem[]; onClose: () => void; start?: number }) {
  const tx = useTranslations();
  const [index, setIndex] = useState(start);
  const [prev, setPrev] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [seconds, setSeconds] = useState<number>(4);
  const [chrome, setChrome] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const count = slides.length;

  const wake = () => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setChrome(false), 2500);
  };

  const go = useCallback(
    (to: number) => {
      setIndex((i) => {
        setPrev(i);
        return ((to % count) + count) % count;
      });
    },
    [count],
  );

  useEffect(() => {
    if (!playing || count < 2) return;
    const t = window.setTimeout(() => go(index + 1), seconds * 1000);
    return () => window.clearTimeout(t);
  }, [playing, index, seconds, count, go]);

  useEffect(() => {
    if (prev === null) return;
    const t = window.setTimeout(() => setPrev(null), FADE_MS);
    return () => window.clearTimeout(t);
  }, [prev, index]);

  // The next photo is loaded before its turn.
  useEffect(() => {
    const next = slides[(index + 1) % count];
    if (next) new Image().src = next.url;
  }, [index, slides, count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else return;
      wake();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const el = root.current;
    void el?.requestFullscreen?.().catch(() => {});
    const onFs = () => !document.fullscreenElement && onClose();
    document.addEventListener("fullscreenchange", onFs);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = overflow;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Swipe left / right on a phone.
  const touch = useRef<number | null>(null);

  if (!count) return null;
  const s = slides[index]!;
  const layer = (i: number, visible: boolean) => {
    const item = slides[i]!;
    return (
      <div key={`${item.id}-${i === index ? "now" : "before"}`} className="absolute inset-0 overflow-hidden transition-opacity ease-in-out" style={{ opacity: visible ? 1 : 0, transitionDuration: `${FADE_MS}ms` }} aria-hidden={!visible}>
        <img src={item.url} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-2xl" />
        <img
          src={item.url}
          alt={item.caption ?? ""}
          className={cn("absolute inset-0 size-full object-contain", playing && KEN_BURNS[i % KEN_BURNS.length])}
          style={{ animationDuration: `${seconds + FADE_MS / 1000}s` }}
        />
      </div>
    );
  };

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal
      aria-label={tx("memories.menu.slideshow")}
      className={cn("fixed inset-0 z-[100] bg-black text-white", !chrome && "cursor-none")}
      onPointerMove={wake}
      onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const x = e.changedTouches[0]?.clientX;
        if (touch.current !== null && x !== undefined && Math.abs(x - touch.current) > 50) go(index + (x < touch.current ? 1 : -1));
        touch.current = null;
      }}
      data-testid="slideshow"
    >
      <style>{`
        @keyframes kb-a { from { transform: scale(1) translate(0, 0) } to { transform: scale(1.12) translate(-2%, -1.5%) } }
        @keyframes kb-b { from { transform: scale(1.12) translate(2%, 1%) } to { transform: scale(1) translate(0, 0) } }
        @keyframes kb-c { from { transform: scale(1) translate(0, 0) } to { transform: scale(1.1) translate(2%, -2%) } }
        @keyframes kb-d { from { transform: scale(1.1) translate(-2%, 1.5%) } to { transform: scale(1.02) translate(1%, 0) } }
        .kb-a, .kb-b, .kb-c, .kb-d { animation-timing-function: ease-in-out; animation-fill-mode: both }
        .kb-a { animation-name: kb-a } .kb-b { animation-name: kb-b } .kb-c { animation-name: kb-c } .kb-d { animation-name: kb-d }
        @media (prefers-reduced-motion: reduce) { .kb-a, .kb-b, .kb-c, .kb-d { animation: none } }
      `}</style>
      {prev !== null && prev !== index && layer(prev, false)}
      {layer(index, true)}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-6 pb-8 pt-24 sm:px-10">
        {s.caption && <p className="max-w-3xl text-xl font-semibold sm:text-2xl">{s.caption}</p>}
        <p className="mt-1 text-sm text-white/80">{[s.city, fmtDate(s.date, "d MMMM yyyy")].filter(Boolean).join(" · ")}</p>
      </div>
      <div className={cn("absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3 transition-opacity", chrome ? "opacity-100" : "opacity-0")}>
        <span className="num rounded-full bg-black/40 px-3 py-1 text-sm backdrop-blur">
          {index + 1} / {count}
        </span>
        <div className="flex items-center gap-1.5">
          <label className="flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1 text-sm backdrop-blur">
            <span className="sr-only sm:not-sr-only">{tx("memories.slideshow.secondsPerPhoto")}</span>
            <NativeSelect variant="ghost" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} aria-label={tx("memories.slideshow.secondsPerPhoto")} triggerClassName="h-6 px-1 text-sm text-white">
              {SLIDE_SECONDS.map((n) => (
                <option key={n} value={n}>
                  {tx("memories.slideshow.seconds", { count: n })}
                </option>
              ))}
            </NativeSelect>
          </label>
          <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? tx("memories.slideshow.pause") : tx("memories.slideshow.play")} className="grid size-10 place-items-center rounded-full bg-black/40 backdrop-blur hover:bg-black/60">
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button type="button" onClick={onClose} aria-label={tx("memories.slideshow.close")} className="grid size-10 place-items-center rounded-full bg-black/40 backdrop-blur hover:bg-black/60">
            <X className="size-5" />
          </button>
        </div>
      </div>
      {count > 1 && (
        <>
          <button type="button" onClick={() => go(index - 1)} aria-label={tx("memories.slideshow.previous")} className={cn("absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur transition-opacity hover:bg-black/60", chrome ? "opacity-100" : "opacity-0")}>
            <ChevronLeft className="size-6" />
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label={tx("memories.slideshow.next")} className={cn("absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur transition-opacity hover:bg-black/60", chrome ? "opacity-100" : "opacity-0")}>
            <ChevronRight className="size-6" />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
