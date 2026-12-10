import { describe, expect, it } from "vitest";
import { buildPlan, chainFlights, localDate, localHour, normalizeSleep, plansFor, shiftBadge, type FlightLeg } from "@/lib/jetlag-plan";

const leg = (id: string, departLocal: string, fromTz: string, arriveLocal: string, toTz: string): FlightLeg => ({ id, departLocal, arriveLocal, fromTz, toTz, fromLabel: fromTz, toLabel: toTz });

// Baku → Dubai → Tokyo, connecting within 24 h: one journey, +5 h east.
const toTokyo = [leg("a", "2027-03-01T22:00", "Asia/Baku", "2027-03-01T23:55", "Asia/Dubai"), leg("b", "2027-03-02T02:40", "Asia/Dubai", "2027-03-02T17:35", "Asia/Tokyo")];

describe("chainFlights", () => {
  it("joins legs within 24 h and splits the return", () => {
    const chains = chainFlights([...toTokyo, leg("c", "2027-03-12T10:00", "Asia/Tokyo", "2027-03-12T16:00", "Asia/Baku")]);
    expect(chains).toHaveLength(2);
    expect(chains[0]!.legs.map((l) => l.id)).toEqual(["a", "b"]);
    expect(chains[0]!.fromTz).toBe("Asia/Baku");
    expect(chains[0]!.toTz).toBe("Asia/Tokyo");
  });

  it("ignores untimed or impossible legs", () => {
    expect(chainFlights([leg("x", "2027-03-01", "Asia/Baku", "2027-03-01", "Europe/Moscow")])).toEqual([]);
    expect(chainFlights([leg("y", "2027-03-01T10:00", "Asia/Baku", "2027-03-01T06:00", "Asia/Baku")])).toEqual([]);
  });
});

describe("buildPlan", () => {
  it("Baku → Moscow (−1 h) needs no adjustment", () => {
    const [chain] = chainFlights([leg("m", "2027-01-20T08:00", "Asia/Baku", "2027-01-20T10:30", "Europe/Moscow")]);
    const plan = buildPlan(chain!, null);
    expect(plan.kind).toBe("none");
    expect(plan.shift).toBe(-1);
    expect(shiftBadge(plan.shift)).toEqual({ hours: "−1h", direction: "west" });
  });

  it("Baku → Tokyo (+5 h east) has 3 days before, the flight day and 3 days after", () => {
    const plan = buildPlan(chainFlights(toTokyo)[0]!, { bed: "23:30", wake: "07:30", adapt: "normal" });
    if (plan.kind !== "plan") throw new Error("expected a plan");
    expect(plan.shift).toBe(5);
    expect(plan.direction).toBe("east");
    const pre = plan.days.filter((d) => d.phase === "pre");
    const post = plan.days.filter((d) => d.phase === "post");
    expect(pre.map((d) => d.date)).toEqual(["2027-02-26", "2027-02-27", "2027-02-28"]);
    expect(plan.days.filter((d) => d.phase === "flight")).toHaveLength(1);
    expect(post).toHaveLength(3);
    // Bedtime moves 1 h earlier each day, in Baku time.
    expect(pre.map((d) => localHour(d.bed, "Asia/Baku"))).toEqual([22.5, 21.5, 20.5]);
    expect(pre.map((d) => localHour(d.wake, "Asia/Baku"))).toEqual([6.5, 5.5, 4.5]);
    // Caffeine stops 8 h before bed.
    expect(localHour(pre[0]!.caffeineCutoff, "Asia/Baku")).toBe(14.5);
    // Going east: morning light, dim evenings.
    expect(pre[0]!.blocks.find((b) => b.kind === "light_seek")!.start).toEqual(pre[0]!.wake);
    // Landing at 17:35 local: the first local day is the next one, on the usual local routine.
    expect(post[0]!.date).toBe("2027-03-03");
    expect(localHour(post[0]!.bed, "Asia/Tokyo")).toBe(23.5);
    expect(localHour(post[0]!.wake, "Asia/Tokyo")).toBe(7.5);
    expect(post[0]!.notes.map((n) => n.code)).toContain("no_long_naps");
  });

  it("sleeps on board during the destination's night", () => {
    const plan = buildPlan(chainFlights(toTokyo)[0]!, null);
    if (plan.kind !== "plan") throw new Error("expected a plan");
    const flight = plan.days.find((d) => d.phase === "flight")!;
    const board = flight.blocks.filter((b) => b.kind === "onboard_sleep");
    // Baku 22:00 → Dubai 23:55 is 03:00–04:55 in Tokyo: sleep. Dubai 02:40 is 07:40 in Tokyo: awake.
    expect(board).toHaveLength(1);
    expect(localHour(board[0]!.start, "Asia/Tokyo")).toBe(3);
    expect(localHour(board[0]!.end, "Asia/Tokyo")).toBeCloseTo(4 + 55 / 60);
    expect(flight.notes[0]!.code).toBe("sleep_on_board");

    const daytime = chainFlights([leg("d", "2027-03-01T08:00", "Asia/Baku", "2027-03-01T15:00", "Asia/Dubai")]);
    const p0 = buildPlan({ ...daytime[0]!, toTz: "Asia/Tokyo" }, null);
    if (p0.kind !== "plan") throw new Error("expected a plan");
    expect(p0.days.find((d) => d.phase === "flight")!.notes[0]!.code).toBe("stay_awake_on_board");

    const overnight = chainFlights([leg("n", "2027-03-01T13:00", "Asia/Baku", "2027-03-02T06:30", "Asia/Tokyo")]);
    const p2 = buildPlan(overnight[0]!, null);
    if (p2.kind !== "plan") throw new Error("expected a plan");
    const b2 = p2.days.find((d) => d.phase === "flight")!.blocks.filter((b) => b.kind === "onboard_sleep");
    expect(b2).toHaveLength(1);
    expect(localHour(b2[0]!.start, "Asia/Tokyo")).toBe(23.5);
    expect(localHour(b2[0]!.end, "Asia/Tokyo")).toBe(6.5);
  });

  it("moves 45 minutes a day for slow adapters", () => {
    const plan = buildPlan(chainFlights(toTokyo)[0]!, { adapt: "slow" });
    if (plan.kind !== "plan") throw new Error("expected a plan");
    expect(plan.stepMinutes).toBe(45);
    expect(plan.days.filter((d) => d.phase === "pre").map((d) => localHour(d.bed, "Asia/Baku"))).toEqual([22.75, 22, 21.25]);
  });

  it("plans the westward return: bedtime later, evening light", () => {
    const [, back] = plansFor([...toTokyo, leg("c", "2027-03-12T10:00", "Asia/Tokyo", "2027-03-12T16:00", "Asia/Baku")], null);
    if (back!.kind !== "plan") throw new Error("expected a plan");
    expect(back!.direction).toBe("west");
    const pre = back!.days.filter((d) => d.phase === "pre");
    expect(pre.map((d) => localHour(d.bed, "Asia/Tokyo"))).toEqual([0.5, 1.5, 2.5]);
    expect(pre[0]!.blocks.find((b) => b.kind === "light_avoid")!.start).toEqual(pre[0]!.wake);
  });

  it("is DST-aware: London → New York is −5 h in winter and −4 h in mid-March", () => {
    const winter = buildPlan(chainFlights([leg("w", "2027-01-10T10:00", "Europe/London", "2027-01-10T13:00", "America/New_York")])[0]!, null);
    const march = buildPlan(chainFlights([leg("s", "2027-03-20T10:00", "Europe/London", "2027-03-20T13:00", "America/New_York")])[0]!, null);
    expect(winter.shift).toBe(-5);
    expect(march.shift).toBe(-4);
  });

  it("keeps early light out of the first mornings after a very large eastward jump", () => {
    // London (GMT) → Tokyo in January: +9 h east.
    const plan = buildPlan(chainFlights([leg("lt", "2027-01-10T19:00", "Europe/London", "2027-01-11T16:00", "Asia/Tokyo")])[0]!, null);
    if (plan.kind !== "plan") throw new Error("expected a plan");
    expect(plan.shift).toBe(9);
    const post = plan.days.filter((d) => d.phase === "post");
    const first = post[0]!;
    expect(first.notes.map((n) => n.code)).toContain("big_east_light");
    expect(first.blocks.find((b) => b.kind === "light_avoid")!.start).toEqual(first.wake);
    expect(post[2]!.notes.map((n) => n.code)).not.toContain("big_east_light");
  });

  it("falls back to the default profile for bad input", () => {
    expect(normalizeSleep({ bed: "25:00", wake: "x", adapt: "fast" as never })).toEqual({ bed: "23:30", wake: "07:30", adapt: "normal" });
  });

  it("localDate reads the calendar date in a zone", () => {
    expect(localDate(new Date("2027-03-01T21:00:00Z"), "Asia/Tokyo")).toBe("2027-03-02");
  });
});
