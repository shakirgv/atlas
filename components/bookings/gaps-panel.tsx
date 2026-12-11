"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { BedDouble, Check, ChevronDown, Plus, Route } from "lucide-react";
import type { Gap } from "@/lib/booking-gaps";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** "Missing bookings": route legs and nights with nothing booked, each with "Add booking" prefilled. */
export function GapsPanel({ gaps, onAdd }: { gaps: Gap[]; onAdd: (gap: Gap) => void }) {
  const tx = useTranslations();
  const [open, setOpen] = useState(gaps.length > 0);
  if (!gaps.length) {
    return (
      <p className="card flex items-center gap-2 px-4 py-3 text-sm font-medium">
        <span className="grid size-6 place-items-center rounded-full bg-visited-soft text-visited">
          <Check className="size-3.5" />
        </span>
        {tx("bookings.gaps.allCovered")} <span className="font-normal text-muted">{tx("bookings.gaps.allCoveredDescription")}</span>
      </p>
    );
  }
  const legs = gaps.filter((g) => g.kind === "leg").length;
  const nights = gaps.reduce((s, g) => s + (g.kind === "stay" ? g.nights : 0), 0);
  return (
    <section className="card overflow-hidden" aria-labelledby="gaps-title">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-ink/[0.03]">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-danger-soft text-danger">
          <Route className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span id="gaps-title" className="block font-semibold">
            {tx("bookings.gaps.title")}
          </span>
          <span className="block text-xs text-muted">{[legs ? `${tr("units.legs", { count: legs })} without transport` : null, nights ? `${tr("units.nights", { count: nights })} without a stay` : null].filter(Boolean).join(" · ")}</span>
        </span>
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="flex flex-col divide-y divide-border border-t border-border">
          {gaps.map((g) => (
            <li key={g.key} className="flex items-center gap-3 px-4 py-2.5">
              {g.kind === "leg" ? <Route className="size-4 shrink-0 text-danger" /> : <BedDouble className="size-4 shrink-0 text-danger" />}
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{g.title}</span>
                <span className="text-muted">
                  {g.kind === "leg" ? [g.date ? fmtDate(g.date, "d MMM") : null, g.detail].filter(Boolean).map((t) => ` · ${t}`).join("") : ` · ${g.detail}`}
                </span>
              </p>
              <Button size="sm" variant="secondary" onClick={() => onAdd(g)}>
                <Plus /> {tx("common.addBooking")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
