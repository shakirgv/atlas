import { tr } from "@/lib/i18n";
/**
 * How ready a trip is: the "Next steps" checklist and the "Prep %" on trip cards, the trip hero and the
 * Dashboard ring. Every step is checked against real data. Pure: server, browser and tests.
 */
import { differenceInCalendarDays } from "date-fns";
import { packingStats, prepShare } from "@/lib/packing";
import { datesInRange, daysBetween, fmtShort, shiftIso, toDate } from "@/lib/dates";
import { isDreamTrip } from "@/lib/map-status";
import { bookingDate, isStayBooking, type TimelineBooking } from "@/lib/timeline";
import type { TripLeg } from "@/lib/trip-legs";
import { slotCounts, tripDocumentSlots } from "@/lib/document-slots";
import { latestPassport } from "@/lib/entry";

export type StepKey = "countries" | "cities" | "dates" | "days" | "budget" | "booking" | "packing" | "documents";
/** `not_due`: it can't be judged yet, so it counts neither for nor against. */
export type StepState = "done" | "partial" | "todo" | "not_due";
/** Opens a dialog where the app has one; `href` is where else it can be fixed. */
export type StepAction = "add-countries" | "edit-trip";

export type Step = {
  key: StepKey;
  label: string;
  state: StepState;
  hint: string;
  count: { done: number; total: number } | null;
  /** 0 to 1, how far this step is. */
  share: number;
  href: string;
  action?: StepAction;
  issues: string[];
};

export type TripProgress = { steps: Step[]; percent: number; open: Step[] };

export const STEP_WEIGHTS: Record<StepKey, number> = { countries: 10, cities: 10, dates: 15, days: 15, budget: 10, booking: 20, packing: 10, documents: 10 };
/** What a dream trip is asked for: planning only. */
const DREAM_STEPS: StepKey[] = ["countries", "cities", "dates", "days", "budget"];
export const PLAN_DAYS_SHARE = 0.8;
export const PACKED_SHARE = 0.8;
export const PACKING_DUE_DAYS = 7;

export type ProgressInput = {
  today: string;
  trip: { id: string; status: string; start_date: string | null; end_date: string | null; total_budget: number | null };
  countries: { id: string; name: string; flag: string; order_index: number; arrive_date: string | null; depart_date: string | null; budget: number | null }[];
  cities: { trip_country_id: string }[];
  days: { trip_country_id: string; date: string | null }[];
  expenses: { kind: string; amount_base: number }[];
  bookings: TimelineBooking[];
  packing: { packed: boolean; category?: string | null; to_buy?: boolean | null }[];
  documents: { type: string; trip_id: string | null; expiry_date: string | null }[];
  legs: TripLeg[];
  /**
   * With it, "Upload documents" counts each stop's "Required for this trip" slots (lib/document-slots),
   * the same ones its Documents tab shows. Without it, only passport and insurance are checked.
   */
  slotData?: Pick<Parameters<typeof tripDocumentSlots>[0], "documents" | "bookings" | "entries">;
};

const gapDays = (from: string, to: string) => differenceInCalendarDays(toDate(to)!, toDate(from)!);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type DateCountry = ProgressInput["countries"][number];

/**
 * What is wrong with the stops' dates, in route order. Leaving one country and arriving in the next on
 * the same day, or on the day after, is neither a gap nor an overlap.
 */
export function dateProblems(countries: DateCountry[], start: string, end: string) {
  const sorted = [...countries].sort((a, b) => a.order_index - b.order_index);
  const issues: { text: string; countryId: string | null }[] = [];
  const bad = new Set<string>();
  const valid: (DateCountry & { arrive_date: string; depart_date: string })[] = [];
  for (const c of sorted) {
    if (!c.arrive_date || !c.depart_date) issues.push({ text: `${c.flag} ${c.name} has no ${!c.arrive_date && !c.depart_date ? "dates" : !c.arrive_date ? "arrival date" : "departure date"}`, countryId: c.id });
    else if (c.depart_date < c.arrive_date) issues.push({ text: tr("lib.tripProgress.endsBeforeStarts", { flag: c.flag, name: c.name }), countryId: c.id });
    else if (c.arrive_date < start || c.depart_date > end) issues.push({ text: tr("lib.tripProgress.outsideTripDates", { flag: c.flag, name: c.name }), countryId: c.id });
    else {
      valid.push(c as DateCountry & { arrive_date: string; depart_date: string });
      continue;
    }
    bad.add(c.id);
  }
  // Gaps between neighbours only mean something once every stop has usable dates.
  const complete = valid.length === sorted.length;
  for (let i = 1; i < valid.length; i++) {
    const a = valid[i - 1]!;
    const b = valid[i]!;
    const gap = gapDays(a.depart_date, b.arrive_date);
    if (gap < 0) {
      issues.push({ text: tr("trips.steps.dates.overlap", { first: a.name, second: b.name, from: fmtShort(b.arrive_date), to: fmtShort(a.depart_date) }), countryId: b.id });
      bad.add(b.id);
    } else if (gap > 1 && complete) {
      issues.push({ text: `${plural(gap - 1, "day")} with no country between ${a.name} and ${b.name}`, countryId: b.id });
      bad.add(b.id);
    }
  }
  if (complete && valid.length) {
    const first = valid[0]!;
    const last = valid.at(-1)!;
    const before = gapDays(start, first.arrive_date);
    const after = gapDays(last.depart_date, end);
    if (before > 0) {
      issues.push({ text: `${plural(before, "day")} with no country before ${first.name}`, countryId: first.id });
      bad.add(first.id);
    }
    if (after > 0) {
      issues.push({ text: `${plural(after, "day")} with no country after ${last.name}`, countryId: last.id });
      bad.add(last.id);
    }
  }
  return { issues, good: sorted.length - bad.size };
}

/** The trip's nights, and how many a booked stay (or an overnight journey) covers. */
export function nightCoverage(start: string | null, end: string | null, bookings: TimelineBooking[]) {
  if (!start || !end || end <= start) return { total: 0, covered: 0 };
  const nights = datesInRange(start, shiftIso(end, -1));
  const covered = new Set<string>();
  for (const b of bookings) {
    if (b.status !== "booked") continue;
    const from = bookingDate(b.start_at);
    if (!from) continue;
    const to = bookingDate(b.end_at);
    // A stay with no check-out covers its first night; a journey covers a night only if it runs past midnight.
    const last = to && to > from ? shiftIso(to, -1) : isStayBooking(b) ? from : null;
    if (!last) continue;
    const first = from < start ? start : from;
    for (let d = first; d <= last && d < end; d = shiftIso(d, 1)) covered.add(d);
  }
  return { total: nights.length, covered: nights.filter((n) => covered.has(n)).length };
}

const stateOf = (done: number, total: number): StepState => (total > 0 && done >= total ? "done" : done > 0 ? "partial" : "todo");

export function tripProgress(input: ProgressInput): TripProgress {
  const { today, trip, countries, cities, days, expenses, bookings, packing, documents, legs } = input;
  const base = `/trips/${trip.id}`;
  const sorted = [...countries].sort((a, b) => a.order_index - b.order_index);
  const arrivals = sorted.flatMap((c) => (c.arrive_date ? [c.arrive_date] : [])).sort();
  const departure = trip.start_date ?? arrivals[0] ?? null;
  const tripDays = daysBetween(trip.start_date, trip.end_date);
  const steps: Step[] = [];
  const add = (s: Omit<Step, "issues" | "share"> & { issues?: string[]; share?: number }) =>
    steps.push({ ...s, issues: s.issues ?? [], share: s.share ?? (s.state === "done" ? 1 : s.count?.total ? Math.min(1, s.count.done / s.count.total) : 0) });

  // 1. Countries
  add({
    key: "countries",
    label: tr("common.addCountries"),
    state: sorted.length ? "done" : "todo",
    hint: sorted.length ? plural(sorted.length, "country", "countries") : tr("trips.steps.countries.empty"),
    count: null,
    href: base,
    action: "add-countries",
  });

  // 2. Cities
  const withCity = new Set(cities.map((c) => c.trip_country_id));
  const covered = sorted.filter((c) => withCity.has(c.id)).length;
  const bare = sorted.find((c) => !withCity.has(c.id));
  add({
    key: "cities",
    label: tr("common.addCities"),
    state: stateOf(covered, sorted.length),
    hint: !sorted.length ? tr("trips.steps.cities.needCountry") : bare ? tr("lib.tripProgress.hasNoCityYet", { flag: bare.flag, name: bare.name }) : tr("trips.steps.cities.complete"),
    count: sorted.length ? { done: covered, total: sorted.length } : null,
    href: bare ? `/countries/${bare.id}` : base,
  });

  // 3. Dates
  if (!trip.start_date || !trip.end_date) {
    add({ key: "dates", label: tr("common.setDates"), state: "todo", hint: tr("trips.steps.dates.needTripDates"), count: null, href: base, action: "edit-trip" });
  } else {
    const { issues, good } = dateProblems(sorted, trip.start_date, trip.end_date);
    const state: StepState = !sorted.length ? "todo" : !issues.length ? "done" : good ? "partial" : "todo";
    add({
      key: "dates",
      label: tr("common.setDates"),
      state,
      hint: !sorted.length ? tr("trips.steps.cities.needCountry") : !issues.length ? tr("trips.steps.dates.ok") : issues.length === 1 ? issues[0]!.text : tr("trips.steps.dates.andMore", { issue: issues[0]!.text, count: issues.length - 1 }),
      count: sorted.length ? { done: good, total: sorted.length } : null,
      href: issues[0]?.countryId ? `/countries/${issues[0].countryId}?edit=1` : base,
      issues: issues.map((i) => i.text),
    });
  }

  // 4. Days
  const planned = new Set(days.flatMap((d) => (d.date && trip.start_date && trip.end_date && d.date >= trip.start_date && d.date <= trip.end_date ? [d.date] : []))).size;
  const needed = Math.ceil(tripDays * PLAN_DAYS_SHARE);
  const unplanned = sorted.find((c) => !days.some((d) => d.trip_country_id === c.id));
  add({
    key: "days",
    label: tr("trips.steps.days.label"),
    state: !tripDays ? "todo" : planned >= needed ? "done" : planned ? "partial" : "todo",
    hint: !tripDays ? tr("trips.steps.days.needDates") : planned >= needed ? tr("lib.tripProgress.planned", { planned, days: tr("units.days", { count: tripDays }) }) : tr("lib.tripProgress.planLeast", { needed, days: tr("units.days", { count: tripDays }) }),
    count: tripDays ? { done: planned, total: tripDays } : null,
    href: `${base}?tab=itinerary${unplanned ? `&country=${unplanned.id}` : ""}`,
  });

  // 5. Budget
  const total = Number(trip.total_budget ?? 0) || sorted.reduce((s, c) => s + Number(c.budget ?? 0), 0);
  const estimates = expenses.filter((e) => e.kind === "planned").reduce((s, e) => s + Number(e.amount_base), 0);
  const parts = Number(total > 0) + Number(estimates > 0);
  add({
    key: "budget",
    label: tr("trips.steps.budget.label"),
    state: stateOf(parts, 2),
    hint: parts === 2 ? tr("trips.steps.budget.complete") : total > 0 ? tr("trips.steps.budget.addEstimates") : estimates > 0 ? tr("trips.steps.budget.setTotal") : tr("trips.steps.budget.both"),
    count: { done: parts, total: 2 },
    href: total > 0 ? `${base}?tab=budget` : base,
    action: total > 0 ? undefined : "edit-trip",
  });

  if (!isDreamTrip(trip)) {
    // 6. Transport and stays
    const bookable = legs.filter((l) => l.mode !== "walk" && l.mode !== "bike");
    const legsBooked = bookable.filter((l) => l.booking === "booked").length;
    const span = trip.start_date && trip.end_date ? { start: trip.start_date, end: trip.end_date } : { start: departure, end: sorted.flatMap((c) => (c.depart_date ? [c.depart_date] : [])).sort().at(-1) ?? null };
    const nights = nightCoverage(span.start, span.end, bookings);
    const done = legsBooked + nights.covered;
    const all = bookable.length + nights.total;
    add({
      key: "booking",
      label: tr("trips.steps.booking.label"),
      state: stateOf(done, all),
      hint: all ? tr("trips.steps.booking.progress", { done, total: all, legs: legsBooked, legsTotal: bookable.length, nights: nights.covered, nightsTotal: nights.total }) : tr("trips.steps.booking.needDates"),
      count: all ? { done, total: all } : null,
      href: `${base}?tab=bookings`,
    });

    // 7. Packing
    // Packed things and "Before you go" tasks done both count; the hint keeps them apart.
    const ps = packingStats(packing);
    const prep = prepShare(packing);
    const packed = prep.done;
    const ratio = prep.share;
    const left = departure ? gapDays(today, departure) : null;
    const due = left !== null && left <= PACKING_DUE_DAYS;
    add({
      key: "packing",
      label: tr("trips.steps.packing.label"),
      state: !due ? "not_due" : ratio >= PACKED_SHARE ? "done" : packed ? "partial" : "todo",
      hint: !due
        ? tr("lib.tripProgress.notYetDueCountsFrom", { days: tr("units.days", { count: PACKING_DUE_DAYS }) })
        : packing.length
          ? `${tr("trips.steps.packing.progress", { packed: ps.packed, total: ps.total })}${ps.beforeYouGo.total ? `, ${tr("packing.progress.beforeYouGo", { done: ps.beforeYouGo.done, total: ps.beforeYouGo.total })}` : ""}`
          : tr("trips.steps.packing.start"),
      count: packing.length ? { done: packed, total: prep.total } : null,
      share: due ? Math.min(1, ratio / PACKED_SHARE) : 0,
      href: `${base}?tab=packing`,
    });

    // 8. Documents
    if (input.slotData) {
      const sd = input.slotData;
      const slots = tripDocumentSlots({ trip, countries, documents: sd.documents, passport: latestPassport(sd.documents), bookings: sd.bookings, entries: sd.entries, legs });
      const all = Object.values(slots).flat();
      const { filled, total } = slotCounts(all);
      const missing = all.filter((x) => !x.done);
      add({
        key: "documents",
        label: tr("trips.steps.documents.label"),
        state: stateOf(filled, total),
        hint: !missing.length ? tr("trips.progress.docsAllSaved") : missing.length === 1 ? tr("trips.progress.docsMissingOne", { document: missing[0]!.label }) : tr("lib.tripProgress.requiredDocumentsMissing", { missingCount: missing.length }),
        count: { done: filled, total },
        href: `${base}?tab=documents`,
        issues: missing.slice(0, 6).map((x) => x.label),
      });
    } else {
    const passport = documents.some((d) => d.type === "passport" && d.expiry_date);
    const insured = documents.some((d) => d.type === "insurance" && (!d.trip_id || d.trip_id === trip.id) && (!d.expiry_date || d.expiry_date >= (departure ?? today)));
    const saved = Number(passport) + Number(insured);
    add({
      key: "documents",
      label: tr("trips.steps.documents.label"),
      state: stateOf(saved, 2),
      hint: saved === 2 ? tr("trips.steps.documents.complete") : passport ? tr("trips.steps.documents.addInsurance") : insured ? tr("trips.steps.documents.addPassport") : tr("trips.steps.documents.both"),
      count: { done: saved, total: 2 },
      href: `${base}?tab=documents`,
    });
    }
  }

  const asked = isDreamTrip(trip) ? steps.filter((s) => DREAM_STEPS.includes(s.key)) : steps;
  const counted = asked.filter((s) => s.state !== "not_due");
  const weight = counted.reduce((s, x) => s + STEP_WEIGHTS[x.key], 0);
  const open = counted.filter((s) => s.state !== "done");
  const raw = weight ? Math.round((counted.reduce((s, x) => s + STEP_WEIGHTS[x.key] * x.share, 0) / weight) * 100) : 0;
  // Rounding must never claim a finished list while a step is open.
  return { steps: asked, percent: open.length ? Math.min(99, raw) : raw, open };
}
