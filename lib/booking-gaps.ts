import { tr } from "@/lib/i18n";
/**
 * What still has no booking on a trip: route legs nothing is booked for (home → first city, city → city,
 * last city → home) and nights no stay covers. Built from the same legs as the trip prep progress and
 * Heads-up (lib/trip-route.ts). Each gap carries a draft that prefills "Add booking". Pure.
 */
import { datesInRange, fmtRangeCompact, shiftIso } from "@/lib/dates";
import { isStay, isTransport } from "@/lib/booking-model";
import type { BookingType } from "@/lib/types";
import type { TripLeg } from "@/lib/trip-legs";

export type GapDraft = {
  type: BookingType;
  trip_id: string;
  trip_country_id: string | null;
  city_id: string | null;
  from_label: string | null;
  to_label: string | null;
  start_at: string | null;
  end_at: string | null;
};

export type Gap =
  | { kind: "leg"; key: string; title: string; detail: string; date: string | null; draft: GapDraft }
  | { kind: "stay"; key: string; title: string; detail: string; date: string; end: string; nights: number; draft: GapDraft };

export type GapStop = { key: string; name: string; tripCountryId: string; arrive: string | null; depart: string | null };
type GapBooking = { type: string; status: string; start_at: string | null; end_at: string | null };

const MODE_TYPE: Record<string, BookingType> = { flight: "flight", train: "train", bus: "bus", ferry: "ferry", car: "car" };
const cityIdOf = (key: string) => (key.startsWith("city:") ? key.slice(5) : null);

/** Nights covered by a live stay, or by a journey that runs past midnight (a night train). */
export function coveredNights(bookings: GapBooking[]): Set<string> {
  const out = new Set<string>();
  for (const b of bookings) {
    if (b.status === "cancelled") continue;
    const from = b.start_at?.slice(0, 10);
    if (!from) continue;
    const to = b.end_at?.slice(0, 10);
    if (isStay(b.type)) {
      const last = to && to > from ? shiftIso(to, -1) : from;
      for (let d = from; d <= last; d = shiftIso(d, 1)) out.add(d);
    } else if (isTransport(b.type) && to && to > from) {
      for (let d = from; d < to; d = shiftIso(d, 1)) out.add(d);
    }
  }
  return out;
}

export function bookingGaps({
  tripId,
  legs,
  stops,
  bookings,
  airportCode = () => null,
}: {
  tripId: string;
  legs: TripLeg[];
  stops: GapStop[];
  bookings: GapBooking[];
  /** The one airport of a city, when it has exactly one ("Kazan" → "KZN"). */
  airportCode?: (city: string, countryCode: string | null) => string | null;
}): Gap[] {
  const out: Gap[] = [];
  for (const l of legs) {
    if (l.booking) continue;
    const type = (l.mode && MODE_TYPE[l.mode]) || ((l.km ?? 0) > 600 || l.from.home || l.to.home ? "flight" : "train");
    const label = (e: TripLeg["from"]) => (type === "flight" ? (airportCode(e.name, e.countryCode) ?? e.name) : e.name);
    out.push({
      kind: "leg",
      key: `leg-${l.key}`,
      title: `${l.from.name} → ${l.to.name}`,
      detail: l.date ? "no booking" : tr("bookings.gaps.noDate"),
      date: l.date,
      draft: {
        type,
        trip_id: tripId,
        trip_country_id: l.to.home ? null : l.to.tripCountryId,
        city_id: l.to.home ? null : cityIdOf(l.to.key),
        from_label: label(l.from),
        to_label: label(l.to),
        start_at: l.date,
        end_at: null,
      },
    });
  }

  const covered = coveredNights(bookings);
  for (const s of stops) {
    if (!s.arrive || !s.depart || s.depart <= s.arrive) continue;
    const open = datesInRange(s.arrive, shiftIso(s.depart, -1)).filter((d) => !covered.has(d));
    // Consecutive nights make one gap: 17 and 18 Feb are "17–19 Feb".
    let run: string[] = [];
    const flush = () => {
      if (!run.length) return;
      const first = run[0]!;
      const end = shiftIso(run.at(-1)!, 1);
      out.push({
        kind: "stay",
        key: `stay-${s.key}-${first}`,
        title: s.name,
        detail: tr("lib.bookingGaps.notCovered", { nights: tr("units.nights", { count: run.length }), range: fmtRangeCompact(first, end) }),
        date: first,
        end,
        nights: run.length,
        draft: { type: "hotel", trip_id: tripId, trip_country_id: s.tripCountryId, city_id: cityIdOf(s.key), from_label: null, to_label: null, start_at: `${first}T14:00`, end_at: `${end}T12:00` },
      });
      run = [];
    };
    for (const d of open) {
      if (run.length && shiftIso(run.at(-1)!, 1) !== d) flush();
      run.push(d);
    }
    flush();
  }
  return out.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
