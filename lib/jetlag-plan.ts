/**
 * Jet lag planner: sleep, light and caffeine timing around a flight (or a chain of flights) that crosses
 * time zones. General guidance only, never medication or supplements. Every moment is kept as a UTC
 * instant, so the page can show it in any zone ("23:00 Baku · 04:00 Tokyo").
 * Pure: server, browser and tests.
 */
import { addDays, format } from "date-fns";
import { shiftHours } from "@/lib/jetlag";
import { wallTimeToUtc } from "@/lib/timezones";

/** Below this many hours no plan is made, only a badge ("−1h · no adjustment needed"). */
export const PLAN_MIN_HOURS = 2;
/** Flights that leave within this many hours of the previous landing form one journey. */
export const CHAIN_GAP_HOURS = 24;
export const MAX_PRE_DAYS = 3;
export const MAX_POST_DAYS = 3;
/** From this eastward shift on, the first mornings at the destination keep out of early light. */
export const BIG_EAST_HOURS = 9;
/** Coffee and tea stop about this long before the target bedtime. */
export const CAFFEINE_HOURS_BEFORE_BED = 8;
/** How far the routine moves per day before departure. */
export const STEP_MINUTES = { normal: 60, slow: 45 } as const;

export type AdaptSpeed = keyof typeof STEP_MINUTES;
export type SleepProfile = { bed: string; wake: string; adapt: AdaptSpeed };
export const DEFAULT_SLEEP: SleepProfile = { bed: "23:30", wake: "07:30", adapt: "normal" };

export type FlightLeg = {
  id: string;
  /** Local wall times in each end's own zone, "2027-01-10T14:30". */
  departLocal: string;
  arriveLocal: string;
  fromTz: string;
  toTz: string;
  fromLabel: string;
  toLabel: string;
};

export type FlightChain = {
  legs: FlightLeg[];
  fromTz: string;
  toTz: string;
  fromLabel: string;
  toLabel: string;
  depart: Date;
  arrive: Date;
};

export type BlockKind = "sleep" | "light_seek" | "light_avoid" | "flight" | "onboard_sleep";
export type PlanBlock = { kind: BlockKind; start: Date; end: Date };

export type PlanNote =
  | { code: "shift_earlier" | "shift_later"; minutes: number }
  | { code: "keep_routine" }
  | { code: "sleep_on_board"; start: Date; end: Date }
  | { code: "stay_awake_on_board" }
  | { code: "local_schedule" }
  | { code: "no_long_naps" }
  | { code: "big_east_light" };

export type PlanDay = {
  phase: "pre" | "flight" | "post";
  /** Day N of its phase, from 1. */
  index: number;
  /** The calendar date in `tz`, the zone you are in that day. */
  date: string;
  tz: string;
  wake: Date;
  bed: Date;
  caffeineCutoff: Date;
  blocks: PlanBlock[];
  notes: PlanNote[];
};

export type JetLagPlan =
  | { kind: "none"; chain: FlightChain; shift: number }
  | { kind: "plan"; chain: FlightChain; shift: number; direction: "east" | "west"; stepMinutes: number; days: PlanDay[] };

const HOUR = 3_600_000;
const MIN = 60_000;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function normalizeSleep(p: Partial<SleepProfile> | null | undefined): SleepProfile {
  return {
    bed: p?.bed && TIME_RE.test(p.bed) ? p.bed : DEFAULT_SLEEP.bed,
    wake: p?.wake && TIME_RE.test(p.wake) ? p.wake : DEFAULT_SLEEP.wake,
    adapt: p?.adapt === "slow" ? "slow" : "normal",
  };
}

const plusDays = (date: string, n: number) => format(addDays(new Date(`${date}T12:00:00Z`), n), "yyyy-MM-dd");
const at = (date: string, hhmm: string, tz: string) => wallTimeToUtc(`${date}T${hhmm}`, tz);
const shiftBy = (d: Date, minutes: number) => new Date(d.getTime() + minutes * MIN);

/** The calendar date of a moment in a zone. */
export function localDate(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Local hour (0–23.99) of a moment in a zone. */
export function localHour(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h + m / 60;
}

/** Bedtime after midnight (such as 00:30) belongs to the evening before. */
const bedOnNextDay = (bed: string) => bed < "12:00";

/** The usual wake and bed moments of a day in a zone: wake that morning, bed that night. */
function usualDay(date: string, tz: string, sleep: SleepProfile) {
  return { wake: at(date, sleep.wake, tz), bed: at(bedOnNextDay(sleep.bed) ? plusDays(date, 1) : date, sleep.bed, tz) };
}

/** Groups flights into journeys: sorted by departure, a leg leaving within 24 h of the last landing joins it. */
export function chainFlights(legs: FlightLeg[]): FlightChain[] {
  const timed = legs
    .map((l) => ({ l, depart: wallTimeToUtc(l.departLocal, l.fromTz), arrive: wallTimeToUtc(l.arriveLocal, l.toTz) }))
    .filter((x) => x.l.departLocal.length >= 16 && x.l.arriveLocal.length >= 16 && x.arrive > x.depart)
    .sort((a, b) => a.depart.getTime() - b.depart.getTime());
  const chains: FlightChain[] = [];
  let current: typeof timed = [];
  const close = () => {
    if (!current.length) return;
    const first = current[0]!;
    const last = current[current.length - 1]!;
    chains.push({
      legs: current.map((x) => x.l),
      fromTz: first.l.fromTz,
      toTz: last.l.toTz,
      fromLabel: first.l.fromLabel,
      toLabel: last.l.toLabel,
      depart: first.depart,
      arrive: last.arrive,
    });
    current = [];
  };
  for (const x of timed) {
    const prev = current[current.length - 1];
    if (prev && x.depart.getTime() - prev.arrive.getTime() > CHAIN_GAP_HOURS * HOUR) close();
    current.push(x);
  }
  close();
  return chains;
}

/** Signed shift of a journey in hours: positive = east (clocks forward). DST-aware on the travel dates. */
export function chainShift(chain: FlightChain): number {
  return shiftHours(chain.fromTz, chain.depart, chain.toTz, chain.arrive);
}

function lightBlocks(direction: "east" | "west", wake: Date, bed: Date, bigEastArrival: boolean): PlanBlock[] {
  if (bigEastArrival) {
    // A very large eastward jump: early local light would push the body clock the wrong way at first.
    return [
      { kind: "light_avoid", start: wake, end: shiftBy(wake, 180) },
      { kind: "light_seek", start: shiftBy(wake, 180), end: shiftBy(wake, 360) },
    ];
  }
  if (direction === "east") {
    return [
      { kind: "light_seek", start: wake, end: shiftBy(wake, 120) },
      { kind: "light_avoid", start: shiftBy(bed, -120), end: bed },
    ];
  }
  return [
    { kind: "light_avoid", start: wake, end: shiftBy(wake, 120) },
    { kind: "light_seek", start: shiftBy(bed, -240), end: shiftBy(bed, -120) },
  ];
}

/** Destination night hours that fall during the flights, an hour or longer each. */
function onboardSleep(chain: FlightChain, sleep: SleepProfile): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const arriveDate = localDate(chain.arrive, chain.toTz);
  for (let back = 2; back >= 0; back--) {
    const night = plusDays(arriveDate, -back - 1);
    const { bed } = usualDay(night, chain.toTz, sleep);
    const wake = at(plusDays(night, 1), sleep.wake, chain.toTz);
    for (const leg of chain.legs) {
      const ls = wallTimeToUtc(leg.departLocal, leg.fromTz);
      const le = wallTimeToUtc(leg.arriveLocal, leg.toTz);
      const start = new Date(Math.max(bed.getTime(), ls.getTime()));
      const end = new Date(Math.min(wake.getTime(), le.getTime()));
      if (end.getTime() - start.getTime() >= HOUR) out.push({ start, end });
    }
  }
  return out;
}

/**
 * The plan for one journey. Under 2 h of shift: "none". Otherwise up to 3 days of moving the routine
 * before departure (1 h a day, 45 min for slow adapters), the flight day, and up to 3 days on local time.
 */
export function buildPlan(chain: FlightChain, profile: Partial<SleepProfile> | null | undefined): JetLagPlan {
  const sleep = normalizeSleep(profile);
  const shift = chainShift(chain);
  const abs = Math.abs(shift);
  if (abs < PLAN_MIN_HOURS) return { kind: "none", chain, shift };
  const direction = shift > 0 ? "east" : "west";
  const sign = direction === "east" ? -1 : 1;
  const step = STEP_MINUTES[sleep.adapt];
  const totalMinutes = Math.round(abs * 60);
  const preDays = Math.min(MAX_PRE_DAYS, Math.ceil(totalMinutes / step));
  const days: PlanDay[] = [];

  // Before departure, in the departure zone.
  const departDate = localDate(chain.depart, chain.fromTz);
  const movedOn = (i: number) => Math.min(totalMinutes, i * step);
  const preShifted = movedOn(preDays);
  for (let i = 1; i <= preDays; i++) {
    const date = plusDays(departDate, i - preDays - 1);
    const moved = movedOn(i);
    const u = usualDay(date, chain.fromTz, sleep);
    const wake = shiftBy(u.wake, sign * moved);
    const bed = shiftBy(u.bed, sign * moved);
    // The night runs to the next morning, which is already moved one more step (or stays put before the flight).
    const nextWake = shiftBy(at(plusDays(date, 1), sleep.wake, chain.fromTz), sign * movedOn(Math.min(i + 1, preDays)));
    days.push({
      phase: "pre",
      index: i,
      date,
      tz: chain.fromTz,
      wake,
      bed,
      caffeineCutoff: shiftBy(bed, -CAFFEINE_HOURS_BEFORE_BED * 60),
      blocks: [{ kind: "sleep", start: bed, end: nextWake }, ...lightBlocks(direction, wake, bed, false)],
      notes: [{ code: direction === "east" ? "shift_earlier" : "shift_later", minutes: moved }],
    });
  }

  // The flight day: the night is the destination's night.
  const board = onboardSleep(chain, sleep);
  const fu = usualDay(departDate, chain.fromTz, sleep);
  const flightWake = shiftBy(fu.wake, sign * preShifted);
  const arriveDate = localDate(chain.arrive, chain.toTz);
  const firstLocal = usualDay(arriveDate, chain.toTz, sleep);
  const landingBed = firstLocal.bed.getTime() > chain.arrive.getTime() ? firstLocal.bed : usualDay(plusDays(arriveDate, 1), chain.toTz, sleep).bed;
  days.push({
    phase: "flight",
    index: 1,
    date: departDate,
    tz: chain.fromTz,
    wake: flightWake,
    bed: landingBed,
    caffeineCutoff: shiftBy(landingBed, -CAFFEINE_HOURS_BEFORE_BED * 60),
    blocks: [
      ...chain.legs.map((l) => ({ kind: "flight" as const, start: wallTimeToUtc(l.departLocal, l.fromTz), end: wallTimeToUtc(l.arriveLocal, l.toTz) })),
      ...board.map((b) => ({ kind: "onboard_sleep" as const, ...b })),
    ],
    notes: board.length ? board.map((b) => ({ code: "sleep_on_board" as const, ...b })) : [{ code: "stay_awake_on_board" }],
  });

  // After arrival, in the destination zone, on the usual local routine.
  const remaining = Math.max(0, totalMinutes - preShifted);
  const postDays = Math.min(MAX_POST_DAYS, Math.max(2, Math.ceil(remaining / step) + 1));
  const bigEast = direction === "east" && abs >= BIG_EAST_HOURS;
  const startPost = localHour(chain.arrive, chain.toTz) < 12 ? arriveDate : plusDays(arriveDate, 1);
  for (let i = 1; i <= postDays; i++) {
    const date = plusDays(startPost, i - 1);
    const u = usualDay(date, chain.toTz, sleep);
    const next = usualDay(plusDays(date, 1), chain.toTz, sleep);
    const notes: PlanNote[] = [{ code: "local_schedule" }, { code: "no_long_naps" }];
    if (bigEast && i <= 2) notes.push({ code: "big_east_light" });
    days.push({
      phase: "post",
      index: i,
      date,
      tz: chain.toTz,
      wake: u.wake,
      bed: u.bed,
      caffeineCutoff: shiftBy(u.bed, -CAFFEINE_HOURS_BEFORE_BED * 60),
      blocks: [{ kind: "sleep", start: u.bed, end: next.wake }, ...lightBlocks(direction, u.wake, u.bed, bigEast && i <= 2)],
      notes,
    });
  }
  return { kind: "plan", chain, shift, direction, stepMinutes: step, days };
}

/** Plans for every journey of a trip: out, between countries and home again. */
export function plansFor(legs: FlightLeg[], profile: Partial<SleepProfile> | null | undefined): JetLagPlan[] {
  return chainFlights(legs).map((c) => buildPlan(c, profile));
}

/** "+5h east" / "−1h west" for a badge. */
export function shiftBadge(shift: number): { hours: string; direction: "east" | "west" | "none" } {
  const abs = Math.abs(shift);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  const hours = `${shift > 0 ? "+" : shift < 0 ? "−" : ""}${h}h${m ? ` ${m}m` : ""}`;
  return { hours, direction: shift > 0 ? "east" : shift < 0 ? "west" : "none" };
}
