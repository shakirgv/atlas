import { describe, expect, it } from "vitest";
import { geoMercator } from "d3-geo";
import { cameraFor, MIN_CAMERA_ZOOM, TILE_SIZE, worldMercator } from "@/lib/map-camera";
import { posterProjection } from "@/lib/poster";

/** Where MapLibre puts a point for a camera, in a map of rect's size (Web Mercator, 512 px tiles). */
function maplibreProject(lng: number, lat: number, cam: { center: [number, number]; zoom: number }, w: number, h: number) {
  const world = TILE_SIZE * 2 ** cam.zoom;
  const x = (l: number) => ((l + 180) / 360) * world;
  const y = (a: number) => ((180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (a * Math.PI) / 360))) / 360) * world;
  return [w / 2 + x(lng) - x(cam.center[0]), h / 2 + y(lat) - y(cam.center[1])];
}

describe("map camera", () => {
  it("puts points where the d3 projection draws them", () => {
    const rect = { x: 40, y: 120, w: 1000, h: 800 };
    const p = posterProjection(rect, "trip", [
      { lat: 41.3, lng: 69.2 },
      { lat: 43.2, lng: 76.9 },
      { lat: 51.1, lng: 71.4 },
    ]);
    const cam = cameraFor(p, rect);
    for (const [lng, lat] of [
      [69.2, 41.3],
      [76.9, 43.2],
      [71.4, 51.1],
    ] as const) {
      const [dx, dy] = p([lng, lat])!;
      const [mx, my] = maplibreProject(lng, lat, cam, rect.w, rect.h);
      expect(mx + rect.x).toBeCloseTo(dx, 3);
      expect(my + rect.y).toBeCloseTo(dy, 3);
    }
  });

  it("keeps a rotated projection's centre on the real longitude", () => {
    const rect = { x: 0, y: 0, w: 600, h: 400 };
    const p = geoMercator().rotate([-170, 0]).scale(300).translate([300, 200]);
    const cam = cameraFor(p, rect);
    expect(cam.center[0]).toBeCloseTo(170, 6);
    expect(cam.zoom).toBeCloseTo(Math.log2((2 * Math.PI * 300) / TILE_SIZE), 9);
  });

  it("fits the whole world, never further out than MapLibre goes", () => {
    const big = worldMercator({ x: 0, y: 0, w: 2048, h: 1000 });
    const [left] = big([-179.9, 0])!;
    const [right] = big([179.9, 0])!;
    expect(left).toBeGreaterThanOrEqual(-0.5);
    expect(right).toBeLessThanOrEqual(2048.5);
    const tiny = worldMercator({ x: 0, y: 0, w: 40, h: 20 });
    expect(cameraFor(tiny, { x: 0, y: 0, w: 40, h: 20 }).zoom).toBeGreaterThanOrEqual(MIN_CAMERA_ZOOM - 1e-9);
  });
});
