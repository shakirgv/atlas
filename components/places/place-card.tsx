"use client";
import type { PlaceVM } from "@/lib/data";
import type { CostParts } from "@/lib/place-money";
import type { PlaceCategory, PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { Cover } from "@/components/common/cover";
import { FlagChip } from "@/components/common/flag";
import { PlaceStatusChip } from "@/components/common/status-chip";
import { CostText, QuickRate } from "./place-bits";
import { MarkVisitedButton } from "./place-row";

/** One card of the Cards view. */
export function PlaceCard({ place: p, cost, onOpen }: { place: PlaceVM; cost: CostParts | null; onOpen: () => void }) {
  const m = PLACE_CATEGORY_META[p.category as PlaceCategory] ?? PLACE_CATEGORY_META.other;
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()} className="card card-hover block cursor-pointer overflow-hidden text-left">
      <Cover src={p.cover_url} alt={p.name} seed={p.id} icon={m.icon} className="aspect-[4/3]">
        <div className="photo-gradient absolute inset-0" />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between">
          {p.country_code ? <FlagChip code={p.country_code} size="sm" onPhoto /> : <span />}
          <PlaceStatusChip status={p.status as PlaceStatus} onPhoto size="sm" />
        </div>
        <div className="absolute inset-x-3.5 bottom-3 text-white">
          <p className="flex items-center gap-1.5 text-xs text-white/85">
            <m.icon className="size-3.5" /> {m.label} · {p.city_name}
          </p>
          <h3 className="line-clamp-2 text-lg font-semibold leading-tight">{p.name}</h3>
        </div>
      </Cover>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted">
          <QuickRate place={p} />
          <CostText parts={cost} />
        </span>
        <MarkVisitedButton place={p} className="size-8" />
      </div>
    </div>
  );
}
