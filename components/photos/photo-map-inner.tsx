"use client";
import { useEffect, useRef } from "react";
import { BookOpen } from "lucide-react";
import { pinBounds, toMapZoom } from "@/lib/map-pins";
import { PinLayer, useBaseMap, type MapLibreMap } from "@/components/map/maplibre";

export type PhotoMarker = { id: string; lat: number; lng: number; label: string; thumb?: string | null; glyph?: string; journal?: boolean };

export type PhotoMapInnerProps = {
  markers: PhotoMarker[];
  /** Tapping a single marker, or a cluster with all its marker ids. */
  onSelect: (ids: string[]) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onReady?: (map: MapLibreMap) => void;
  fitKey: string;
  /** "select" (default) reports a tapped cluster's ids; "zoom" zooms into it, and fans out markers that share a spot. */
  clusterClick?: "select" | "zoom";
};

function PhotoFace({ m }: { m: PhotoMarker }) {
  return (
    <span data-testid="photo-marker" className="grid size-11 place-items-center overflow-hidden rounded-full border-2 border-white bg-accent text-white shadow-[0_4px_12px_rgb(0_0_0/.3)]">
      {m.thumb ? (
        <img src={m.thumb} alt="" className="size-full object-cover" draggable={false} />
      ) : m.journal ? (
        <span data-testid="journal-marker" className="grid place-items-center">
          <BookOpen className="size-5" aria-hidden />
        </span>
      ) : (
        <span className="text-[14px] font-semibold leading-none">{m.glyph ?? "•"}</span>
      )}
    </span>
  );
}

function PhotoCluster({ count }: { count: number }) {
  return (
    <span data-testid="photo-cluster" className="num grid size-[46px] place-items-center rounded-full border-[3px] border-white bg-accent text-[14px] font-bold leading-none text-white shadow-[0_4px_14px_rgb(0_0_0/.32)]">
      {count}
    </span>
  );
}

/** MapLibre with clustered photo pins. Load through next/dynamic with ssr:false. */
export default function PhotoMapInner({ markers, onSelect, onMapClick, onReady, fitKey, clusterClick = "select" }: PhotoMapInnerProps) {
  const { container, map } = useBaseMap({ center: [20, 10], zoom: toMapZoom(2), onClick: onMapClick });

  useEffect(() => {
    if (map) onReady?.(map);
  }, [map, onReady]);

  const framed = useRef(false);
  useEffect(() => {
    if (!map || !markers.length) return;
    const animate = framed.current;
    framed.current = true;
    if (markers.length === 1) map.easeTo({ center: [markers[0]!.lng, markers[0]!.lat], zoom: toMapZoom(12), animate });
    else map.fitBounds(pinBounds(markers)!, { padding: 48, maxZoom: toMapZoom(12), animate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);

  return (
    <div ref={container} style={{ height: "100%", width: "100%" }}>
      {map && (
        <PinLayer
          map={map}
          pins={markers}
          renderPin={(m) => <PhotoFace m={m} />}
          pinLabel={(m) => m.label}
          onPinClick={(m) => onSelect([m.id])}
          cluster={{
            radius: 56,
            renderCluster: (n) => <PhotoCluster count={n} />,
            label: (n) => `${n} ${clusterClick === "zoom" ? "memories" : "photos"}`,
            // In "select" mode a click shows the cluster's photos instead of zooming; the strip has a button to zoom in.
            onClick: clusterClick === "zoom" ? "zoom" : onSelect,
          }}
        />
      )}
    </div>
  );
}
