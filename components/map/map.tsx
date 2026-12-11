"use client";
import { tr } from "@/lib/i18n";
import dynamic from "next/dynamic";
import { MapPinned } from "lucide-react";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import type { MapMarker, MapProps } from "./tomtom-map";

export type { MapMarker };

const TomTomMap = dynamic(() => import("./tomtom-map"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

/** Client-only MapLibre map on TomTom tiles, with an empty state when nothing has coordinates. */
export function MapView({ className, emptyLabel, allowEmpty, ...props }: MapProps & { emptyLabel?: string; allowEmpty?: boolean }) {
  if (!props.markers.length && !allowEmpty) {
    return (
      <div className={cn("grid place-items-center overflow-hidden bg-surface-2 text-center", className)}>
        <div className="flex flex-col items-center gap-2 p-6 text-sm text-muted">
          <MapPinned className="size-6 text-accent" />
          {emptyLabel ?? tr("map.nothingYet")}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("relative isolate overflow-hidden bg-surface-2", className)}>
      <TomTomMap {...props} />
    </div>
  );
}
