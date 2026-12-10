/**
 * Bridges d3 Mercator projections and MapLibre cameras, so a TomTom map rendered for a rectangle lines up
 * exactly with route lines, dots and labels drawn over it by the same projection. Pure, so tests can check it.
 */
import { geoMercator, type GeoProjection } from "d3-geo";

export type CameraRect = { x: number; y: number; w: number; h: number };

/** MapLibre's world is 512 px wide at zoom 0. */
export const TILE_SIZE = 512;
/** MapLibre won't go further out than this. */
export const MIN_CAMERA_ZOOM = -2;

/** The part of the world a "whole world" map shows: Antarctica and the far north left out, as on the live map. */
export const WORLD_SOUTH = -58;
export const WORLD_NORTH = 78;

const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** The MapLibre camera that shows what a d3 Mercator projection shows in `rect`, for a map exactly that size. */
export function cameraFor(projection: GeoProjection, rect: CameraRect): { center: [number, number]; zoom: number } {
  const zoom = Math.log2((2 * Math.PI * projection.scale()) / TILE_SIZE);
  const c = projection.invert?.([rect.x + rect.w / 2, rect.y + rect.h / 2]) ?? [0, 0];
  return { center: [wrapLng(c[0]), Math.max(-85, Math.min(85, c[1]))], zoom };
}

/** A Mercator projection that fits the whole world (without Antarctica) into `rect`. */
export function worldMercator(rect: CameraRect, pad = 0): GeoProjection {
  const p = geoMercator().fitExtent(
    [
      [rect.x + pad, rect.y + pad],
      [rect.x + rect.w - pad, rect.y + rect.h - pad],
    ],
    {
      type: "MultiPoint",
      coordinates: [
        [-179.9, WORLD_SOUTH],
        [179.9, WORLD_NORTH],
      ],
    },
  );
  // MapLibre can't zoom out past its minimum; a tiny rectangle gets the furthest view it can show.
  const minScale = (TILE_SIZE * 2 ** MIN_CAMERA_ZOOM) / (2 * Math.PI);
  if (p.scale() < minScale) {
    const [cx, cy] = p([0, (WORLD_SOUTH + WORLD_NORTH) / 2]) ?? [0, 0];
    const k = minScale / p.scale();
    const [tx, ty] = p.translate();
    p.scale(minScale).translate([rect.x + rect.w / 2 + (tx - cx) * k, rect.y + rect.h / 2 + (ty - cy) * k]);
  }
  return p.clipExtent([
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y + rect.h],
  ]);
}
