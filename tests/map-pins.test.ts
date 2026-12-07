import { describe, expect, it } from "vitest";
import { clusterIndex, clusterItems, MAX_MAP_ZOOM, mustSpiderfy, pinBounds, repairColor, repairStyleColors, spiderOffsets, tomtomCaptionUrl, tomtomStyleUrl, toMapZoom } from "@/lib/map-pins";

describe("TomTom style", () => {
  it("follows the app theme, for the map and its points of interest", () => {
    const light = new URL(tomtomStyleUrl("light", "KEY"));
    const dark = new URL(tomtomStyleUrl("dark", "KEY"));
    expect(light.searchParams.get("map")).toBe("2/basic_street-light");
    expect(light.searchParams.get("poi")).toBe("2/poi_light");
    expect(dark.searchParams.get("map")).toBe("2/basic_street-dark");
    expect(dark.searchParams.get("poi")).toBe("2/poi_dark");
    expect(light.searchParams.get("key")).toBe("KEY");
  });
  it("asks for the latest 22.2.1 style, with the wildcard unescaped", () => {
    expect(tomtomStyleUrl("light", "KEY")).toMatch(/^https:\/\/api\.tomtom\.com\/style\/1\/style\/22\.2\.1-\*\?/);
  });
  it("gets the attribution from TomTom's Copyright API", () => {
    expect(tomtomCaptionUrl("a b")).toBe("https://api.tomtom.com/map/2/copyrights/caption.json?key=a%20b");
  });
});

describe("zoom levels", () => {
  it("turns a Leaflet zoom into the same view in MapLibre", () => {
    expect(toMapZoom(13)).toBe(12);
    expect(toMapZoom(0)).toBe(0);
    expect(MAX_MAP_ZOOM).toBe(18);
  });
});

const pins = [
  { id: "a", lat: 41.0, lng: 29.0 },
  { id: "b", lat: 41.0001, lng: 29.0001 },
  { id: "c", lat: 35.0, lng: 139.0 },
];

describe("clustering", () => {
  it("merges nearby pins when zoomed out and splits them when zoomed in", () => {
    const index = clusterIndex(pins, 48);
    const far = clusterItems(index, 2);
    const cluster = far.find((i) => i.kind === "cluster");
    expect(cluster).toMatchObject({ kind: "cluster", count: 2 });
    expect(cluster && cluster.kind === "cluster" ? [...cluster.ids].sort() : []).toEqual(["a", "b"]);
    expect(far.filter((i) => i.kind === "point").map((i) => (i.kind === "point" ? i.id : ""))).toEqual(["c"]);
    expect(clusterItems(index, MAX_MAP_ZOOM).every((i) => i.kind === "point")).toBe(true);
  });

  it("keeps pins on the very same spot together at the closest zoom, to be fanned out", () => {
    const same = [
      { id: "x", lat: 48.8584, lng: 2.2945 },
      { id: "y", lat: 48.8584, lng: 2.2945 },
      { id: "z", lat: 48.8584, lng: 2.2945 },
    ];
    const items = clusterItems(clusterIndex(same, 48), MAX_MAP_ZOOM);
    expect(items).toHaveLength(1);
    const only = items[0]!;
    expect(only.kind).toBe("cluster");
    if (only.kind === "cluster") {
      expect(only.count).toBe(3);
      expect(mustSpiderfy(only)).toBe(true);
    }
  });

  it("zooms rather than fans out a cluster that can still split", () => {
    const only = clusterItems(clusterIndex(pins, 48), 2).find((i) => i.kind === "cluster");
    expect(only && only.kind === "cluster" && mustSpiderfy(only)).toBe(false);
  });

  it("clamps zooms outside the range", () => {
    const index = clusterIndex(pins, 48);
    expect(clusterItems(index, -3)).toEqual(clusterItems(index, 0));
    expect(clusterItems(index, 30)).toEqual(clusterItems(index, MAX_MAP_ZOOM));
  });
});

describe("spiderfy", () => {
  it("fans a few markers out on a circle with no two on top of each other", () => {
    const o = spiderOffsets(5);
    expect(o).toHaveLength(5);
    expect(new Set(o.map(([x, y]) => `${x},${y}`)).size).toBe(5);
    const r = o.map(([x, y]) => Math.round(Math.hypot(x, y)));
    expect(Math.max(...r) - Math.min(...r)).toBeLessThanOrEqual(1);
  });

  it("uses a growing spiral for many, keeping neighbours a marker apart", () => {
    const o = spiderOffsets(20);
    expect(o).toHaveLength(20);
    for (let i = 1; i < o.length; i++) {
      expect(Math.hypot(o[i]![0] - o[i - 1]![0], o[i]![1] - o[i - 1]![1])).toBeGreaterThan(30);
    }
    expect(Math.hypot(...o[19]!)).toBeGreaterThan(Math.hypot(...o[0]!));
  });

  it("returns nothing for no markers", () => {
    expect(spiderOffsets(0)).toEqual([]);
  });
});

describe("bounds", () => {
  it("is west-south to east-north", () => {
    expect(pinBounds(pins)).toEqual([
      [29.0, 35.0],
      [139.0, 41.0001],
    ]);
    expect(pinBounds([])).toBeNull();
  });
});

describe("style colour repair", () => {
  it("adds the missing percent signs MapLibre requires", () => {
    expect(repairColor("hsl(0,0,95%)")).toBe("hsl(0,0%,95%)");
    expect(repairColor("hsla(210, 20, 30, 0.5)")).toBe("hsla(210, 20%, 30%, 0.5)");
  });
  it("leaves valid colours alone", () => {
    expect(repairColor("hsl(45, 35%, 92%)")).toBe("hsl(45, 35%, 92%)");
    expect(repairColor("#fff")).toBe("#fff");
  });
  it("repairs colours nested in layers and expressions without touching other values", () => {
    const style = { layers: [{ id: "a", paint: { "text-color": ["interpolate", ["linear"], ["zoom"], 6, "hsl(0,0,95%)", 10, "hsl(4, 30%, 20%)"], "text-opacity": 1 } }] };
    expect(repairStyleColors(style)).toEqual({ layers: [{ id: "a", paint: { "text-color": ["interpolate", ["linear"], ["zoom"], 6, "hsl(0,0%,95%)", 10, "hsl(4, 30%, 20%)"], "text-opacity": 1 } }] });
  });
});
