import { describe, expect, it } from "vitest";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-50m.json";
import { countryCollection, countryColorPairs, dashInWidths, legCoordinates, routeCollection, unwrapLngs } from "@/lib/globe-map";

const colors = { visited: "#v", planned: "#p", wishlist: "#w", dream: "#d", ongoing: "#o" };
const allOn = { visited: true, planned: true, wishlist: true, dream: true };

describe("countryCollection", () => {
  const fc = countryCollection(world as unknown as Topology<{ countries: GeometryCollection }>);
  const codes = new Set(fc.features.map((f) => f.properties.code));

  it("gives each shape its alpha-2 code", () => {
    expect(codes.has("FR")).toBe(true);
    expect(codes.has("AZ")).toBe(true);
  });

  it("includes small countries the 1:110m map left out", () => {
    for (const code of ["SG", "MT", "BH", "MC", "MV"]) expect(codes.has(code)).toBe(true);
  });
});

describe("countryColorPairs", () => {
  it("colours by status, ongoing in the accent", () => {
    const pairs = countryColorPairs({ FR: { status: "visited" }, JP: { status: "planned", display: "ongoing" }, PE: { status: "wishlist" } }, allOn, colors);
    expect(pairs).toEqual(["FR", "#v", "JP", "#o", "PE", "#w"]);
  });

  it("leaves out statuses whose layer is off", () => {
    expect(countryColorPairs({ FR: { status: "visited" }, PE: { status: "wishlist" } }, { ...allOn, wishlist: false }, colors)).toEqual(["FR", "#v"]);
  });
});

describe("route lines", () => {
  it("keeps longitudes continuous across the antimeridian", () => {
    expect(unwrapLngs([
      [170, 0],
      [-170, 0],
    ])).toEqual([
      [170, 0],
      [190, 0],
    ]);
  });

  it("draws flights along the great circle and ground legs straight", () => {
    const tokyo = { lat: 35.7, lng: 139.7 };
    const sf = { lat: 37.8, lng: -122.4 };
    const flight = legCoordinates(tokyo, sf, true, 16);
    expect(flight).toHaveLength(17);
    // The arc bends north of both ends and crosses the Pacific, not Eurasia.
    expect(Math.max(...flight.map((c) => c[1]))).toBeGreaterThan(45);
    expect(flight.at(-1)![0]).toBeCloseTo(360 - 122.4, 5);
    expect(legCoordinates(tokyo, { lat: 34.7, lng: 135.5 }, false)).toHaveLength(2);
  });

  it("styles legs by transport mode", () => {
    const fc = routeCollection([
      [
        { id: "a", lat: 0, lng: 0 },
        { id: "b", lat: 1, lng: 1, mode: "flight" },
        { id: "c", lat: 2, lng: 2, mode: "train" },
        { id: "d", lat: 3, lng: 3 },
      ],
    ]);
    expect(fc.features.map((f) => [f.properties.mode, f.properties.dash, f.properties.set])).toEqual([
      ["flight", "6 6", true],
      ["train", "solid", true],
      [null, "3 5", false],
    ]);
  });

  it("turns pixel dashes into line widths", () => {
    expect(dashInWidths("solid")).toBeNull();
    expect(dashInWidths("6 6")).toEqual([3, 3]);
  });
});
