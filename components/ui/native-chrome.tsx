"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { CircleAlert } from "lucide-react";

type Rect = { top: number; bottom: number; left: number; width: number };
const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, width: r.width };
};

/** Places a bubble above the anchor (below when there is no room), kept inside the window. */
function useBubblePosition(anchor: Rect | null, gap = 8) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; below: boolean } | null>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!anchor || !el) return setPos(null);
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.top - height - gap < 8;
    const top = below ? anchor.bottom + gap : anchor.top - height - gap;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, anchor.left + anchor.width / 2 - width / 2));
    setPos({ top, left, below });
  }, [anchor, gap]);
  return { ref, pos };
}

/**
 * Every `title="…"` in the app shows the app's own tooltip instead of the browser's grey box: on hover the
 * attribute is parked in `data-tip` (so the browser has nothing to show) and put back when the pointer
 * leaves, so the title still names the element for assistive tech. Mouse only, as the browser's are.
 */
function TitleTooltips() {
  const [tip, setTip] = React.useState<{ text: string; rect: Rect } | null>(null);
  const { ref, pos } = useBubblePosition(tip?.rect ?? null, 6);
  React.useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let el: HTMLElement | null = null;
    let timer: number | undefined;
    const hide = () => {
      window.clearTimeout(timer);
      setTip(null);
    };
    const restore = () => {
      hide();
      if (el && el.dataset.tip != null) {
        if (!el.hasAttribute("title")) el.setAttribute("title", el.dataset.tip);
        delete el.dataset.tip;
      }
      el = null;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>("[title], [data-tip]") : null;
      if (target === el) return;
      restore();
      if (!(target instanceof HTMLElement) || target instanceof HTMLIFrameElement || target.closest("[data-native-title]")) return;
      const text = target.getAttribute("title") ?? target.dataset.tip;
      if (!text?.trim()) return;
      el = target;
      el.dataset.tip = text;
      el.removeAttribute("title");
      timer = window.setTimeout(() => {
        if (el === target && target.isConnected) setTip({ text, rect: rectOf(target) });
      }, 450);
    };
    const out = (e: PointerEvent) => !e.relatedTarget && restore();
    document.addEventListener("pointerover", over, true);
    document.addEventListener("pointerout", out, true);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", restore);
    return () => {
      restore();
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("pointerout", out, true);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", restore);
    };
  }, []);
  if (!tip) return null;
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className="pointer-events-none fixed z-[100] max-w-xs whitespace-pre-line rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-bg shadow-lg animate-in fade-in-0 zoom-in-95"
    >
      {tip.text}
    </div>,
    document.body,
  );
}

/**
 * Replaces the browser's "Please fill out this field" bubble with the app's own: the first invalid field of
 * a submit is focused and scrolled to, and the message sits beside it until the field changes. A hidden
 * field behind one of the app's pickers points the bubble at the picker's button.
 */
function ValidationBubbles() {
  const [bubble, setBubble] = React.useState<{ text: string; rect: Rect; field: Element } | null>(null);
  const { ref, pos } = useBubblePosition(bubble?.rect ?? null);
  React.useEffect(() => {
    let last = 0;
    let timer: number | undefined;
    const onInvalid = (e: Event) => {
      const field = e.target as HTMLInputElement;
      if (!(field instanceof HTMLElement)) return;
      e.preventDefault();
      // A submit fires "invalid" on every bad field at once; only the first one gets the bubble.
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      const anchor = (field.hasAttribute("data-native-bridge") ? field.parentElement?.querySelector<HTMLElement>("button") : null) ?? field;
      anchor.scrollIntoView({ block: "nearest", behavior: "smooth" });
      anchor.focus({ preventScroll: true });
      window.clearTimeout(timer);
      // Read the position once the scroll has settled.
      timer = window.setTimeout(() => setBubble({ text: field.validationMessage, rect: rectOf(anchor), field }), 180);
    };
    const clear = (e: Event) => setBubble((b) => (b && (e.type !== "input" && e.type !== "change" ? true : e.target === b.field) ? null : b));
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", clear, true);
    document.addEventListener("change", clear, true);
    document.addEventListener("pointerdown", clear, true);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("resize", clear);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", clear, true);
      document.removeEventListener("change", clear, true);
      document.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("resize", clear);
    };
  }, []);
  React.useEffect(() => {
    if (!bubble) return;
    const t = window.setTimeout(() => setBubble(null), 6000);
    return () => window.clearTimeout(t);
  }, [bubble]);
  if (!bubble) return null;
  return createPortal(
    <div
      ref={ref}
      role="alert"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className="pointer-events-none fixed z-[100] flex max-w-xs items-center gap-2 rounded-xl border border-danger/40 bg-surface px-3 py-2 text-[13px] font-medium text-ink shadow-lg animate-in fade-in-0 zoom-in-95"
    >
      <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden />
      {bubble.text}
    </div>,
    document.body,
  );
}

/** The app's stand-ins for browser chrome that has no component of its own: tooltips and validation bubbles. */
export function NativeChrome() {
  return (
    <>
      <TitleTooltips />
      <ValidationBubbles />
    </>
  );
}
