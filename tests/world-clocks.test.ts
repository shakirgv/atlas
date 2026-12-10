import { describe, expect, it } from "vitest";
import { callAcross, currentAndNext, goodCallHours, offsetFromHome, offsetLabel, worldClocks } from "@/lib/world-clocks";

const cities = [
  { name: "Moscow", tz: "Europe/Moscow", arrive: "2027-01-20", depart: "2027-01-26" },
  { name: "Saint Petersburg", tz: "Europe/Moscow", arrive: "2027-01-26", depart: "2027-02-02" },
  { name: "Tokyo", tz: "Asia/Tokyo", arrive: "2027-03-02", depart: "2027-03-12" },
];
const home = { tz: "Asia/Baku", city: "Baku" };

describe("worldClocks", () => {
  it("home, the current city, the next city, then my own zones, without repeats", () => {
    const list = worldClocks({ home, cities, today: "2027-01-22", custom: [{ tz: "America/New_York", label: "Office" }, { tz: "Asia/Baku", label: "Mum" }] });
    expect(list.map((c) => [c.label, c.role])).toEqual([
      ["Baku", "home"],
      ["Moscow", "current"],
      ["Tokyo", "next"],
      ["Office", "custom"],
    ]);
  });

  it("finds the city of today on a change-over day, and the next one in another zone", () => {
    expect(currentAndNext(cities, "2027-01-26").current?.name).toBe("Saint Petersburg");
    expect(currentAndNext(cities, "2027-01-22").next?.name).toBe("Tokyo");
    expect(currentAndNext(cities, "2027-02-10")).toMatchObject({ current: null, next: { name: "Tokyo" } });
  });

  it("drops unknown zones", () => {
    expect(worldClocks({ home: { tz: "Not/AZone", city: null }, cities: [], today: "2027-01-01", custom: [] })).toEqual([]);
  });
});

describe("offsets", () => {
  it("Moscow is an hour behind Baku, Tokyo five ahead", () => {
    const at = new Date("2027-01-22T12:00:00Z");
    expect(offsetLabel(offsetFromHome("Europe/Moscow", "Asia/Baku", at))).toBe("−1h");
    expect(offsetLabel(offsetFromHome("Asia/Tokyo", "Asia/Baku", at))).toBe("+5h");
    expect(offsetLabel(offsetFromHome("Asia/Kolkata", "Asia/Baku", at))).toBe("+1h 30m");
  });

  it("follows daylight saving time", () => {
    expect(offsetLabel(offsetFromHome("America/New_York", "Asia/Baku", new Date("2027-01-15T12:00:00Z")))).toBe("−9h");
    expect(offsetLabel(offsetFromHome("America/New_York", "Asia/Baku", new Date("2027-07-15T12:00:00Z")))).toBe("−8h");
    expect(offsetLabel(offsetFromHome("Europe/London", "Asia/Baku", new Date("2027-07-15T12:00:00Z")))).toBe("−3h");
  });
});

describe("call planner", () => {
  const clocks = worldClocks({ home, cities, today: "2027-01-22", custom: [{ tz: "America/New_York", label: "Office" }] });

  it("shows one moment in every zone, with the day it falls on", () => {
    const slots = callAcross(clocks, "Asia/Baku", "2027-01-22", "09:00");
    expect(slots.map((s) => [s.label, s.time, s.dayShift, s.awake])).toEqual([
      ["Baku", "09:00", 0, true],
      ["Moscow", "08:00", 0, true],
      ["Tokyo", "14:00", 0, true],
      ["Office", "00:00", 0, false],
    ]);
    expect(callAcross(clocks, "Asia/Baku", "2027-01-22", "02:00").find((s) => s.label === "Office")).toMatchObject({ time: "17:00", dayShift: -1 });
  });

  it("finds hours that suit everyone", () => {
    expect(goodCallHours(clocks.slice(0, 3), "Asia/Baku", "2027-01-22")).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"]);
    expect(goodCallHours(clocks, "Asia/Baku", "2027-01-22")).toEqual([]);
  });
});

describe("analog clock hands", () => {
  it("read the wall time of the zone, DST included", async () => {
    const { wallClock, isNight } = await import("@/components/clocks/analog-clock");
    expect(wallClock("Asia/Baku", new Date("2027-01-22T20:54:07Z"))).toEqual({ h: 0, m: 54, s: 7 });
    expect(wallClock("America/New_York", new Date("2027-01-22T20:54:07Z")).h).toBe(15);
    expect(wallClock("America/New_York", new Date("2027-07-22T20:54:07Z")).h).toBe(16);
    expect([isNight(0), isNight(6), isNight(19), isNight(20)]).toEqual([true, false, false, true]);
  });
});
