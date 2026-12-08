"use client";
import { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * A tooltip that also works by tap and can hold a long, scrollable list: opens on hover, focus or click,
 * and stays open while the pointer is over it.
 */
export function Hint({ label, content, children, className, contentClassName }: { label: string; content: React.ReactNode; children: React.ReactNode; className?: string; contentClassName?: string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const set = (next: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), delay);
  };
  const hover = {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && set(true, 150),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType === "mouse" && set(false, 150),
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn("rounded-full focus-visible:outline-2 focus-visible:outline-accent", className)}
          {...hover}
          // A hover has already opened it, so a mouse click must not toggle it shut.
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            window.clearTimeout(timer.current);
            setOpen((o) => (window.matchMedia("(hover: hover)").matches ? true : !o));
          }}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent {...hover} onOpenAutoFocus={(e) => e.preventDefault()} className={cn("w-auto max-w-72 p-3 text-xs", contentClassName)}>
        {content}
      </PopoverContent>
    </Popover>
  );
}
