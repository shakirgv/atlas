import { tr } from "@/lib/i18n";
/**
 * The jet lag planner's inputs and outputs around the plan itself: flight legs from bookings, the badge a
 * flight booking shows, "Add to itinerary" proposals and today's reminder. Pure: server, browser and tests.
 * General sleep, light and caffeine timing only. No medication.
 */
import { codeInLabel } from "@/lib/airports";
import { extrasOf, isCancelled } from "@/lib/booking-model";
import { chainFlights, chainShift, localDate, PLAN_MIN_HOURS, shiftBadge, type FlightLeg, type JetLagPlan, type PlanDay } from "@/lib/jetlag-plan";
import type { Booking } from "@/lib/types";

export type LegSource = Pick<Booking, "id" | "type" | "status" | "start_at" | "end_at" | "from_label" | "to_label"> & Partial<Pick<Booking, "start_tz" | "end_tz" | "details">>;
/** Each end's zone when it is known some other way (the bookings page resolves them from airports and cities). */
export type ZoneOf = (b: LegSource) => { start: string | null; end: string | null } | null;

const wall = (v: string | null | undefined) => (v && v.length >= 16 ? v.slice(0, 16) : null);

/** "Baku (GYD)": the city and its airport code when both are known, else whichever is. */
export function endLabel(city: string | null | undefined, code: string | null | undefined, fallback: string | null | undefined): string {
  if (city && code) return `${city} (${code})`;
  return city || code || fallback || "";
}

/** Timed, live flight bookings with a zone on both ends, as legs. `cityOf` names a city for an airport code. */
export function flightLegs(list: LegSource[], zoneOf?: ZoneOf, cityOf?: (code: string) => string | null): FlightLeg[] {
  return list.flatMap((b) => {
    if (b.type !== "flight" || isCancelled(b)) return [];
    const departLocal = wall(b.start_at);
    const arriveLocal = wall(b.end_at);
    if (!departLocal || !arriveLocal) return [];
    const x = extrasOf(b as Booking);
    const z = zoneOf?.(b);
    const fromTz = x.startTz ?? z?.start ?? x.details.from?.tz ?? null;
    const toTz = x.endTz ?? z?.end ?? x.details.to?.tz ?? null;
    if (!fromTz || !toTz) return [];
    const fromCode = x.details.from?.code ?? codeInLabel(b.from_label);
    const toCode = x.details.to?.code ?? codeInLabel(b.to_label);
    const fromLabel = endLabel(x.details.from?.city ?? (fromCode ? cityOf?.(fromCode) : null), fromCode, b.from_label);
    const toLabel = endLabel(x.details.to?.city ?? (toCode ? cityOf?.(toCode) : null), toCode, b.to_label);
    return [{ id: b.id, departLocal, arriveLocal, fromTz, toTz, fromLabel, toLabel }];
  });
}

export type JetLagBadge = { hours: string; direction: "east" | "west" | "none"; ready: boolean };

/** booking id → "+5h east · plan ready", on the first flight of each journey. Under 2 h: no plan, and no badge. */
export function jetLagBadges(legs: FlightLeg[]): Map<string, JetLagBadge> {
  const out = new Map<string, JetLagBadge>();
  for (const chain of chainFlights(legs)) {
    const shift = chainShift(chain);
    if (Math.abs(shift) < PLAN_MIN_HOURS) continue;
    const b = shiftBadge(shift);
    out.set(chain.legs[0]!.id, { ...b, ready: true });
  }
  return out;
}

/** "HH:MM" of a moment in a zone, 24-hour. */
export function hhmm(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

export type ProposalKind = "light_seek" | "light_avoid" | "caffeine" | "bed";
export type WellbeingProposal = {
  /** Stable for a plan: "<first leg id>:<phase><index>:<kind>". */
  id: string;
  kind: ProposalKind;
  /** The calendar date and time in the zone of that day. */
  date: string;
  time: string;
  /** Until when, for light windows. */
  until: string | null;
  tz: string;
  phase: PlanDay["phase"];
};

/**
 * One itinerary stop per light window, caffeine cutoff and bedtime of each plan day. The stops are saved only
 * when I apply them; days without an itinerary day (before the trip) are left for me to see, not saved.
 */
export function wellbeingProposals(plan: JetLagPlan): WellbeingProposal[] {
  if (plan.kind !== "plan") return [];
  const key = plan.chain.legs[0]!.id;
  const out: WellbeingProposal[] = [];
  for (const day of plan.days) {
    const base = { tz: day.tz, phase: day.phase };
    const prefix = `${key}:${day.phase}${day.index}`;
    for (const b of day.blocks) {
      if (b.kind !== "light_seek" && b.kind !== "light_avoid") continue;
      out.push({ ...base, id: `${prefix}:${b.kind}:${b.start.getTime()}`, kind: b.kind, date: localDate(b.start, day.tz), time: hhmm(b.start, day.tz), until: hhmm(b.end, day.tz) });
    }
    // The flight day ends with the first night at the destination: its bedtime and cutoff are local there.
    const tz = day.phase === "flight" ? plan.chain.toTz : day.tz;
    out.push({ ...base, tz, id: `${prefix}:caffeine`, kind: "caffeine", date: localDate(day.caffeineCutoff, tz), time: hhmm(day.caffeineCutoff, tz), until: null });
    out.push({ ...base, tz, id: `${prefix}:bed`, kind: "bed", date: localDate(day.bed, tz), time: hhmm(day.bed, tz), until: null });
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

export const PROPOSAL_TITLE: Record<ProposalKind, string> = {
  get light_seek() { return tr("jetlag.proposals.stopTitle.lightSeek"); },
  get light_avoid() { return tr("jetlag.proposals.stopTitle.lightAvoid"); },
  get caffeine() { return tr("jetlag.proposals.stopTitle.caffeine"); },
  get bed() { return tr("jetlag.proposals.stopTitle.bed"); },
};

export function proposalNote(p: WellbeingProposal): string {
  switch (p.kind) {
    case "light_seek":
      return tr("jetlag.proposals.note.lightSeek", { time: p.until ?? "" });
    case "light_avoid":
      return tr("jetlag.proposals.note.lightAvoid", { time: p.until ?? "" });
    case "caffeine":
      return tr("jetlag.proposals.note.caffeine");
    case "bed":
      return p.phase === "post" ? tr("jetlag.proposals.note.bedAfter") : tr("jetlag.proposals.note.bedBefore");
  }
}

/** Today's step of a plan, for a reminder: the plan day whose date is today in its own zone. */
export function todaysStep(plans: JetLagPlan[], now: Date): { plan: Extract<JetLagPlan, { kind: "plan" }>; day: PlanDay } | null {
  for (const plan of plans) {
    if (plan.kind !== "plan") continue;
    const day = plan.days.find((d) => d.date === localDate(now, d.tz));
    if (day) return { plan, day };
  }
  return null;
}

export type JetLagReminder = { id: string; title: string; detail: string; href: string };

/** Today's jet lag step as a notification: once per plan day. `tripOf` maps a flight booking to its trip. */
export function jetLagReminder(plans: JetLagPlan[], now: Date, tripOf: (bookingId: string) => string | null): JetLagReminder | null {
  const step = todaysStep(plans, now);
  if (!step) return null;
  const { plan, day } = step;
  const key = plan.chain.legs[0]!.id;
  const tripId = tripOf(key);
  const tz = day.phase === "flight" ? plan.chain.toTz : day.tz;
  const title = day.phase === "flight" ? tr("jetlag.reminder.flightTitle") : tr(day.phase === "pre" ? "jetlag.reminder.beforeTitle" : "jetlag.reminder.afterTitle", { number: day.index });
  const detail =
    day.phase === "flight"
      ? tr("jetlag.reminder.flightBody", { bed: hhmm(day.bed, tz), coffee: hhmm(day.caffeineCutoff, tz) })
      : tr("jetlag.reminder.dayBody", { wake: hhmm(day.wake, tz), bed: hhmm(day.bed, tz), coffee: hhmm(day.caffeineCutoff, tz) });
  return { id: `${key}:${day.phase}${day.index}:${day.date}`, title, detail, href: tripId ? `/trips/${tripId}#jetlag` : "/bookings" };
}
