import { describe, expect, it } from "vitest";
import { EXPORT_ASPECTS, EXPORT_PRESETS } from "@/lib/map-export";
import type { MapTrip } from "@/lib/map-trips";
import { placeCode, posterData, posterDates, posterPlan, posterProjection, posterUnit, POSTER_TEMPLATES, type PosterShow, type PosterTemplate } from "@/lib/poster";
import type { LegEnd, TripLeg } from "@/lib/trip-legs";
import { routeFromLegs } from "@/lib/map-trips";
import { videoSize } from "@/components/map/video-recorder";

const end = (key: string, name: string, lat: number, lng: number, extra: Partial<LegEnd> = {}): LegEnd => ({ key, name, lat, lng, tripCountryId: "tc", countryCode: "KZ", arrive: null, depart: null, nights: null, ...extra });
const leg = (from: LegEnd, to: LegEnd, mode: string | null, extra: Partial<TripLeg> = {}): TripLeg => ({ key: `${from.key}-${to.key}`, from, to, tripCountryId: "tc", mode, date: null, time: null, booking: "booked", bookingTitle: null, km: 1000, isReturn: false, ...extra });
const baku = end("home", "Baku", 40.41, 49.87, { home: true });
const astana = end("ast", "Astana", 51.17, 71.45, { arrive: "2027-03-18", depart: "2027-03-20", nights: 2 });
const almaty = end("ala", "Almaty", 43.24, 76.89, { arrive: "2027-03-20", depart: "2027-03-25", nights: 5 });
const legs = [leg(baku, astana, "flight", { date: "2027-03-18", time: "07:40" }), leg(astana, almaty, "train", { date: "2027-03-20" }), leg(almaty, baku, null, { isReturn: true, booking: null })];

const trip: MapTrip = {
  id: "t1",
  title: "Kazakhstan by rail",
  status: "planning",
  dream: false,
  start: "2027-03-18",
  end: "2027-03-25",
  countries: [{ id: "tc", code: "KZ", name: "Kazakhstan", flag: "🇰🇿", status: "planned", arrive: "2027-03-18", depart: "2027-03-25", transport: null, cities: 2 }],
  route: routeFromLegs(legs),
  cities: [],
  legs,
};

const SHOW: PosterShow = { ...EXPORT_PRESETS.detailed.layers, dream: false, stats: true, legend: true, dates: true, cityList: true, tripStats: true, photos: true };
const SHAPES = ["9:16", "1:1", "16:9", "a3"] as const;

describe("poster data", () => {
  const data = posterData([trip], { title: trip.title, selectedPhotos: ["a", "b", "c", "d", "e"] });

  it("carries dates, stays with nights, stats and boarding-pass legs", () => {
    expect(data.dates).toBe("18–25 Mar 2027");
    expect(data.stamp).toEqual({ month: "MAR", year: "2027" });
    expect(data.stays).toEqual([
      { name: "Astana", nights: 2 },
      { name: "Almaty", nights: 5 },
    ]);
    expect(data.tripStats).toMatchObject({ cities: 2, days: 8 });
    expect(data.legs.map((l) => `${l.fromCode}-${l.toCode}`)).toEqual(["BAK-AST", "AST-ALM", "ALM-BAK"]);
    expect(data.legs[2]).toMatchObject({ booked: false, ret: true });
    expect(data.photos).toHaveLength(4);
    expect(data.states.KZ).toBe("planned");
  });

  it("makes place codes from names", () => {
    expect(placeCode("São Paulo")).toBe("SAO");
    expect(placeCode("Ō")).toBe("OXX");
    expect(posterDates(null, null)).toBeNull();
  });

  it("hides what has no data", () => {
    const bare = posterData([{ ...trip, legs: [], route: [], start: null, end: null, countries: [{ ...trip.countries[0]!, arrive: null, depart: null }] }], { title: "Someday" });
    const plan = posterPlan("minimal", 1080, 1920, bare, SHOW);
    expect(plan.has).toMatchObject({ dates: false, cityList: false, tripStats: false, photos: false });
  });
});

describe("poster plans", () => {
  const data = posterData([trip], { title: trip.title, selectedPhotos: ["a", "b"] });

  for (const template of Object.keys(POSTER_TEMPLATES) as PosterTemplate[])
    for (const shape of SHAPES)
      it(`${template} ${shape}: the map and every box fit on the poster`, () => {
        const { width: W, height: H } = EXPORT_ASPECTS[shape];
        const plan = posterPlan(template, W, H, data, SHOW);
        const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= W + 0.5 && r.y + r.h <= H + 0.5;
        expect(plan.map.w).toBeGreaterThan(W * 0.3);
        expect(plan.map.h).toBeGreaterThan(H * 0.2);
        expect(inside(plan.map)).toBe(true);
        for (const [name, box] of Object.entries(plan.boxes)) expect(inside(box), name).toBe(true);
        expect(plan.titleLines.length).toBeGreaterThan(0);
      });

  it("scales with the image width, so a 2x file is the 1x layout doubled", () => {
    const a = posterPlan("boarding", 1080, 1920, data, SHOW);
    const b = posterPlan("boarding", 2160, 3840, data, SHOW);
    expect(b.u).toBeCloseTo(2 * a.u, 9);
    expect(b.map.h).toBeCloseTo(2 * a.map.h, 6);
    expect(b.legRows).toBe(a.legRows);
    expect(posterUnit(1920, 1080)).toBeCloseTo(1.2, 9);
  });

  it("frames the trip, or the whole world", () => {
    const rect = { x: 0, y: 0, w: 1000, h: 800 };
    const fit = posterProjection(rect, "trip", data.framePoints);
    for (const p of data.framePoints) {
      const [x, y] = fit([p.lng, p.lat])!;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1000);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(800);
    }
    const world = posterProjection(rect, "world", data.framePoints);
    expect(world.scale()).toBeLessThan(fit.scale());
  });
});

describe("video sizes", () => {
  it("puts the resolution on the short side, in even pixels", () => {
    expect(videoSize("9:16", 1080)).toMatchObject({ width: 1080, height: 1920 });
    expect(videoSize("9:16", 720)).toMatchObject({ width: 720, height: 1280 });
    expect(videoSize("16:9", 720)).toMatchObject({ width: 1280, height: 720 });
    expect(videoSize("1:1", 720)).toMatchObject({ width: 720, height: 720 });
  });
});

describe("video watermark", () => {
  const data = posterData([trip], { title: trip.title });
  const fonts = { display: "serif", body: "sans-serif", hand: "cursive", mono: "monospace" };
  for (const template of Object.keys(POSTER_TEMPLATES) as PosterTemplate[]) {
    it(`shows the Atlas mark instead of the credit line on ${template}`, async () => {
      const { createElement } = await import("react");
      const { renderToStaticMarkup } = await import("react-dom/server");
      const { Poster } = await import("@/components/map/poster");
      const { EXPORT_PALETTES } = await import("@/lib/map-export");
      const plan = posterPlan(template, 1080, 1920, data, SHOW);
      const props = { template, plan, data, show: SHOW, palette: EXPORT_PALETTES.dark, fonts, framing: "trip" as const, shapes: [], attribution: "©TomTom", hole: true };
      const video = renderToStaticMarkup(createElement(Poster, { ...props, watermark: true }));
      expect(video).toContain('data-testid="poster-watermark"');
      expect(video).toContain(">Atlas<");
      expect(video).not.toContain("TomTom");
      expect(renderToStaticMarkup(createElement(Poster, props))).not.toContain("poster-watermark");
    });
  }
});
