import { describe, expect, it } from "vitest";
import { buildPlayback, CITY_VIEW_ZOOM, drawnLines, frameAt, HOLD_SECONDS, legSeconds, legZoom, speedForLength, stepTimes } from "@/lib/route-playback";
import type { LegEnd, TripLeg } from "@/lib/trip-legs";

const end = (key: string, name: string, lat: number, lng: number, extra: Partial<LegEnd> = {}): LegEnd => ({ key, name, lat, lng, tripCountryId: "tc", countryCode: "KZ", arrive: null, depart: null, nights: null, ...extra });
const leg = (from: LegEnd, to: LegEnd, mode: string | null, extra: Partial<TripLeg> = {}): TripLeg => ({ key: `${from.key}-${to.key}`, from, to, tripCountryId: "tc", mode, date: null, time: null, booking: "booked", bookingTitle: null, km: 0, isReturn: false, ...extra });

const baku = end("home", "Baku", 40.41, 49.87, { home: true });
const astana = end("ast", "Astana", 51.17, 71.45, { arrive: "2027-03-18", depart: "2027-03-20", nights: 2 });
const almaty = end("ala", "Almaty", 43.24, 76.89, { arrive: "2027-03-20", depart: "2027-03-25", nights: 5 });
const LEGS = [leg(baku, astana, "flight"), leg(astana, almaty, "train"), leg(almaty, baku, null, { isReturn: true, booking: null })];

describe("route playback", () => {
  const p = buildPlayback(LEGS);

  it("has a stop per city, home at both ends, and a hold after every leg", () => {
    expect(p.stops.map((s) => s.name)).toEqual(["Baku", "Astana", "Almaty", "Baku"]);
    expect(p.stops[1]!.label).toBe("18–20 Mar, 2 nights");
    expect(p.legs).toHaveLength(3);
    expect(p.legs[2]!.ghost).toBe(true);
    const holds = p.segments.filter((s) => s.kind === "hold");
    expect(holds).toHaveLength(4);
    expect(holds.slice(1).every((h) => Math.abs(h.t1 - h.t0 - HOLD_SECONDS) < 1e-9)).toBe(true);
    expect(p.duration).toBeCloseTo(1 + 3 * HOLD_SECONDS + p.legs.reduce((s, l) => s + legSeconds(l.km), 0), 6);
  });

  it("is a pure function of time", () => {
    expect(frameAt(p, 3.3, 600)).toEqual(frameAt(p, 3.3, 600));
    expect(frameAt(p, -5)).toEqual(frameAt(p, 0));
    expect(frameAt(p, 1e9)).toEqual(frameAt(p, p.duration));
  });

  it("rests on the first city with its card, then flies with the icon and draws the line behind it", () => {
    const start = frameAt(p, 0.5);
    expect(start.icon).toBeNull();
    expect(start.card?.name).toBe("Baku");
    expect(start.camera.zoom).toBe(CITY_VIEW_ZOOM);
    const move = p.segments[1]!;
    const mid = frameAt(p, (move.t0 + move.t1) / 2);
    expect(mid.icon?.mode).toBe("flight");
    expect(mid.card).toBeNull();
    expect(mid.drawn[0]).toBeGreaterThan(0);
    expect(mid.drawn[0]).toBeLessThan(1);
    expect(mid.drawn[1]).toBe(0);
    expect(mid.camera.zoom).toBeLessThan(CITY_VIEW_ZOOM);
    const lines = drawnLines(p, mid.drawn);
    expect(lines).toHaveLength(1);
    // The line ends where the icon is.
    const tip = lines[0]!.coords.at(-1)!;
    expect(tip[0]).toBeCloseTo(mid.icon!.lng, 6);
    expect(tip[1]).toBeCloseTo(mid.icon!.lat, 6);
  });

  it("ends on home with the whole route drawn and the last card up", () => {
    const f = frameAt(p, p.duration);
    expect(f.done).toBe(true);
    expect(f.drawn).toEqual([1, 1, 1]);
    expect(f.card?.home).toBe(true);
    expect(f.card?.opacity).toBe(1);
  });

  it("gives reduced motion one still per stop and the video a speed for its length", () => {
    expect(stepTimes(p)).toHaveLength(4);
    expect(speedForLength(p, 10) * 10).toBeCloseTo(p.duration, 6);
    expect(speedForLength(buildPlayback([]), 10)).toBe(1);
  });

  it("pulls the camera back further for long legs, within limits", () => {
    expect(legZoom(5000, 600)).toBeLessThan(legZoom(300, 600));
    expect(legZoom(1, 600)).toBe(CITY_VIEW_ZOOM);
    expect(legSeconds(10)).toBeGreaterThanOrEqual(1.4);
    expect(legSeconds(40000)).toBeLessThanOrEqual(4.5);
  });

  it("skips legs without coordinates and copes with an empty trip", () => {
    const q = buildPlayback([leg(baku, end("x", "Nowhere", NaN, NaN, { lat: null as unknown as number }), "car"), ...LEGS.slice(0, 1)]);
    expect(q.legs).toHaveLength(1);
    const empty = frameAt(buildPlayback([]), 2);
    expect(empty.done).toBe(true);
    expect(empty.icon).toBeNull();
  });
});
