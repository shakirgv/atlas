"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Check, CloudOff, EyeOff, ShoppingCart, X } from "lucide-react";
import { packingStats } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { FilterChip, Progress } from "@/components/ui/misc";
import { ItemRow } from "./item-row";
import { usePacking } from "./store";
import { useGroups } from "./packing-view";

const SWIPE = 72;

/** Swipe right: packed. Swipe left: to buy. Vertical scrolling is left alone. */
function SwipeRow({ item, children }: { item: PackingItem; children: React.ReactNode }) {
  const tx = useTranslations();
  const { data, setState } = usePacking();
  const [dx, setDx] = useState(0);
  const [touching, setTouching] = useState(false);
  const start = useRef<{ x: number; y: number; locked: boolean | null } | null>(null);
  return (
    <li className="relative overflow-hidden rounded-lg">
      <div className={cn("absolute inset-0 flex items-center px-4 text-sm font-medium", dx > 0 ? "justify-start bg-visited-soft" : "justify-end bg-planned-soft")} aria-hidden>
        {dx > 0 ? (
          <>
            <Check className="mr-1.5 size-4" /> {tx("packing.states.packed")}
          </>
        ) : dx < 0 ? (
          <>
            {tx("packing.states.toBuy")} <ShoppingCart className="ml-1.5 size-4" />
          </>
        ) : null}
      </div>
      <div
        className="relative bg-surface"
        style={{ transform: `translateX(${dx}px)`, transition: touching ? "none" : "transform 150ms" }}
        onTouchStart={(e) => {
          const t = e.touches[0]!;
          start.current = { x: t.clientX, y: t.clientY, locked: null };
          setTouching(true);
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const t = e.touches[0]!;
          const x = t.clientX - s.x;
          const y = t.clientY - s.y;
          // Decide once whether this is a swipe or a scroll.
          if (s.locked === null && (Math.abs(x) > 8 || Math.abs(y) > 8)) s.locked = Math.abs(x) > Math.abs(y);
          if (s.locked) setDx(Math.max(-120, Math.min(120, x)));
        }}
        onTouchEnd={() => {
          if (dx > SWIPE) setState([item.id], "packed");
          else if (dx < -SWIPE && data.ready) setState([item.id], "to_buy");
          start.current = null;
          setTouching(false);
          setDx(0);
        }}
        onTouchCancel={() => {
          start.current = null;
          setTouching(false);
          setDx(0);
        }}
      >
        {children}
      </div>
    </li>
  );
}

/** Keeps the screen on while packing, where the browser can. */
function useWakeLock() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const get = () =>
      nav.wakeLock!.request("screen")
        .then((l) => {
          if (alive) lock = l;
          else void l.release();
        })
        .catch(() => {});
    void get();
    // The lock is dropped when the tab is hidden; take it again on return.
    const onVisible = () => document.visibilityState === "visible" && void get();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/** A focused, full-screen list for packing with a phone in one hand. */
export function PackingMode({ onClose, onDetails, onMove }: { onClose: () => void; onDetails: (i: PackingItem) => void; onMove: (i: PackingItem) => void }) {
  const t = useTranslations();
  const { data, items, online, queued } = usePacking();
  const [hidePacked, setHidePacked] = useState(true);
  const { groups } = useGroups({ groupBy: "category", hidePacked, search: "" });
  const stats = packingStats(items);
  useWakeLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={t("packing.toolbar.packingMode")} className="fixed inset-0 z-50 overflow-y-auto bg-bg">
      <div className="sticky top-0 z-10 border-b border-border bg-bg/95 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted">{data.trip.title}</p>
            <p className="font-display text-xl font-semibold">
              {tr.rich("packing.percentPacked", { percent: Math.round(stats.share * 100), strong: (c) => <span className="num">{c}</span> })}{" "}
              <span className="num text-sm font-normal text-muted">
                {stats.packed}/{stats.total}
              </span>
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("packing.mode.close")}>
            <X />
          </Button>
        </div>
        <div className="mx-auto mt-2 max-w-xl">
          <Progress value={stats.share * 100} color="var(--visited)" />
          <div className="mt-2 flex items-center gap-2">
            <FilterChip active={hidePacked} onClick={() => setHidePacked(!hidePacked)}>
              <EyeOff /> {t("packing.toolbar.hidePacked")}
            </FilterChip>
            <span className="text-xs text-muted">{t("packing.mode.swipeHint")}</span>
          </div>
          {(!online || queued > 0) && (
            <p role="status" className="mt-2 flex items-center gap-1.5 rounded-lg bg-planned-soft px-2 py-1 text-xs">
              <CloudOff className="size-3.5" aria-hidden /> {online ? t("packing.packingMode.syncing", { changes: tr("units.changes", { count: queued }) }) : t("packing.offlineBanner")}
            </p>
          )}
        </div>
      </div>
      <div className="mx-auto flex max-w-xl flex-col gap-5 px-3 py-4 pb-[max(env(safe-area-inset-bottom),24px)]">
        {!groups.length && <p className="py-12 text-center text-muted">{hidePacked ? t("packing.packingMode.everythingPackedHaveGoodTrip") : t("packing.packingMode.nothingList")}</p>}
        {groups.map((g) => {
          const Icon = g.icon;
          return (
            <section key={g.id} aria-label={g.title}>
              <h2 className="mb-1 flex items-center gap-2 px-1 text-base font-semibold">
                <Icon className="size-4 text-muted" aria-hidden /> {g.title}
              </h2>
              <ul className="flex flex-col gap-1">
                {g.items.map((i) => (
                  <SwipeRow key={i.id} item={i}>
                    <ItemRow item={i} onDetails={onDetails} onMove={onMove} big />
                  </SwipeRow>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
