import { describe, expect, it } from "vitest";
import { flightLegs, hhmm, jetLagBadges, proposalNote, todaysStep, wellbeingProposals, type LegSource } from "@/lib/jetlag-legs";
import { plansFor } from "@/lib/jetlag-plan";

const booking = (id: string, start: string | null, end: string | null, startTz: string | null, endTz: string | null, extra: Partial<LegSource> = {}): LegSource => ({
  id,
  type: "flight",
  status: "booked",
  start_at: start,
  end_at: end,
  from_label: "GYD",
  to_label: "NRT",
  start_tz: startTz,
  end_tz: endTz,
  details: {},
  ...extra,
});

const tokyo = [booking("a", "2027-03-01T22:00:00+00:00", "2027-03-01T23:55:00+00:00", "Asia/Baku", "Asia/Dubai"), booking("b", "2027-03-02T02:40", "2027-03-02T17:35", "Asia/Dubai", "Asia/Tokyo")];

describe("flightLegs", () => {
  it("reads local wall times and saved zones", () => {
    const legs = flightLegs(tokyo);
    expect(legs.map((l) => [l.id, l.departLocal, l.fromTz, l.toTz])).toEqual([
      ["a", "2027-03-01T22:00", "Asia/Baku", "Asia/Dubai"],
      ["b", "2027-03-02T02:40", "Asia/Dubai", "Asia/Tokyo"],
    ]);
  });

  it("skips cancelled, untimed, zoneless and non-flight bookings", () => {
    expect(
      flightLegs([
        booking("c", "2027-03-01T10:00", "2027-03-01T12:00", "Asia/Baku", "Europe/Moscow", { status: "cancelled" }),
        booking("d", "2027-03-01", "2027-03-01", "Asia/Baku", "Europe/Moscow"),
        booking("e", "2027-03-01T10:00", "2027-03-01T12:00", null, null),
        booking("f", "2027-03-01T10:00", "2027-03-01T12:00", "Asia/Baku", "Europe/Moscow", { type: "train" }),
      ]),
    ).toEqual([]);
  });

  it("falls back to the endpoints' zones and a resolver", () => {
    const viaDetails = booking("g", "2027-03-01T10:00", "2027-03-01T12:00", null, null, { details: { from: { tz: "Asia/Baku", city: "Baku", code: "GYD" }, to: { tz: "Europe/Moscow", city: "Moscow", code: "VKO" } } });
    expect(flightLegs([viaDetails])[0]).toMatchObject({ fromTz: "Asia/Baku", toTz: "Europe/Moscow", fromLabel: "Baku (GYD)", toLabel: "Moscow (VKO)" });
    const viaResolver = booking("h", "2027-03-01T10:00", "2027-03-01T12:00", null, null);
    expect(flightLegs([viaResolver], () => ({ start: "Asia/Baku", end: "Asia/Tokyo" }))[0]).toMatchObject({ fromTz: "Asia/Baku", toTz: "Asia/Tokyo" });
  });
});

describe("jetLagBadges", () => {
  it("puts '+5h east · plan ready' on the first flight of the journey only", () => {
    const badges = jetLagBadges(flightLegs(tokyo));
    expect(badges.get("a")).toEqual({ hours: "+5h", direction: "east", ready: true });
    expect(badges.has("b")).toBe(false);
  });

  it("shows nothing under 2 h (Baku → Moscow)", () => {
    expect(jetLagBadges(flightLegs([booking("m", "2027-01-20T08:00", "2027-01-20T10:30", "Asia/Baku", "Europe/Moscow")])).size).toBe(0);
  });
});

describe("wellbeingProposals", () => {
  const [plan] = plansFor(flightLegs(tokyo), { bed: "23:30", wake: "07:30", adapt: "normal" });

  it("proposes light, caffeine and bedtime stops on local dates and times", () => {
    const list = wellbeingProposals(plan!);
    const preBed = list.filter((p) => p.phase === "pre" && p.kind === "bed").map((p) => [p.date, p.time]);
    expect(preBed).toEqual([
      ["2027-02-26", "22:30"],
      ["2027-02-27", "21:30"],
      ["2027-02-28", "20:30"],
    ]);
    const firstPost = list.find((p) => p.phase === "post" && p.kind === "bed");
    expect(firstPost).toMatchObject({ date: "2027-03-03", time: "23:30", tz: "Asia/Tokyo" });
    expect(list.find((p) => p.kind === "caffeine")?.time).toBe("14:30");
    expect(list.every((p, i) => i === 0 || list[i - 1]!.date + list[i - 1]!.time <= p.date + p.time)).toBe(true);
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
  });

  it("notes say what to do, never a dose", () => {
    for (const p of wellbeingProposals(plan!)) {
      const note = proposalNote(p);
      expect(note).toContain("General guidance, not medical advice.");
      expect(note).not.toMatch(/\bmg\b|melatonin|pill|tablet|dose/i);
    }
  });

  it("is empty when no adjustment is needed", () => {
    const [none] = plansFor(flightLegs([booking("m", "2027-01-20T08:00", "2027-01-20T10:30", "Asia/Baku", "Europe/Moscow")]), null);
    expect(wellbeingProposals(none!)).toEqual([]);
  });
});

describe("todaysStep", () => {
  it("finds the plan day of today in its own zone", () => {
    const plans = plansFor(flightLegs(tokyo), null);
    expect(todaysStep(plans, new Date("2027-02-27T09:00:00Z"))?.day).toMatchObject({ phase: "pre", index: 2 });
    expect(todaysStep(plans, new Date("2027-01-01T09:00:00Z"))).toBeNull();
  });

  it("hhmm is 24-hour in the given zone", () => {
    expect(hhmm(new Date("2027-03-02T08:35:00Z"), "Asia/Tokyo")).toBe("17:35");
  });
});

describe("jetLagReminder", () => {
  it("says today's times once per plan day", async () => {
    const { jetLagReminder } = await import("@/lib/jetlag-legs");
    const plans = plansFor(flightLegs(tokyo), null);
    const r = jetLagReminder(plans, new Date("2027-02-27T09:00:00Z"), () => "trip-1");
    expect(r).toEqual({ id: "a:pre2:2027-02-27", title: "Jet lag plan · before the flight, day 2", detail: "Up at 05:30, bed at 21:30. Last coffee 13:30.", href: "/trips/trip-1#jetlag" });
    expect(jetLagReminder(plans, new Date("2027-01-01T09:00:00Z"), () => null)).toBeNull();
  });
});

describe("leg labels", () => {
  it("name the city with its airport code", () => {
    const b = booking("k", "2027-02-10T08:05", "2027-02-10T09:35", "Asia/Baku", "Europe/Moscow", { from_label: "Baku (GYD)", to_label: "VKO" });
    const cityOf = (code: string) => ({ GYD: "Baku", VKO: "Moscow" })[code] ?? null;
    expect(flightLegs([b], undefined, cityOf)[0]).toMatchObject({ fromLabel: "Baku (GYD)", toLabel: "Moscow (VKO)" });
    expect(flightLegs([b])[0]).toMatchObject({ fromLabel: "GYD", toLabel: "VKO" });
  });
});
