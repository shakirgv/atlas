import { tr } from "@/lib/i18n";
/**
 * What the city page works out from the rows it loads: the days of the stay, the next stop, the stays
 * and legs, the budget, which places are on a day, and when the live forecast takes over. Pure: server,
 * browser and tests.
 */
import { stayDates, travelDayFor, type TravelDay } from "@/lib/stay";
import { isStayBooking, bookingDate } from "@/lib/timeline";
import { formatLocalTime, offsetMinutesAt } from "@/lib/timezones";
import type { Booking, Expense, ItineraryDay, ItineraryItem } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Days here */
/* ------------------------------------------------------------------ */

export type StayDayRow = {
  /** The calendar date, or null for an itinerary day that has none. */
  date: string | null;
  day: ItineraryDay | null;
  /** Stops planned on that day. */
  stops: number;
  /** The date is shared with the next or the previous city. */
  travel: { other: string; direction: "leaving" | "arriving" } | null;
};

/**
 * Every day of a city's stay, travel days included. A date with no itinerary day yet is listed too, so
 * the card always has as many rows as the stay has days. Without dates it falls back to the city's own days.
 * `countryDays` are all itinerary days of the country: a travel day belongs to one of its two cities.
 */
export function stayDayRows(
  city: { id: string; arrive_date: string | null; depart_date: string | null },
  countryDays: ItineraryDay[],
  items: Pick<ItineraryItem, "day_id">[],
  travel: Map<string, TravelDay>,
): StayDayRow[] {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.day_id, (counts.get(i.day_id) ?? 0) + 1);
  const dates = stayDates(city.arrive_date, city.depart_date);
  if (!dates.length) {
    return countryDays
      .filter((d) => d.city_id === city.id)
      .sort((a, b) => a.day_number - b.day_number)
      .map((day) => ({ date: day.date, day, stops: counts.get(day.id) ?? 0, travel: travelDayFor(city.id, day.date, travel) }));
  }
  const byDate = new Map<string, ItineraryDay>();
  // A day of this city wins a shared date over the neighbour's day.
  for (const d of [...countryDays].sort((a, b) => Number(a.city_id === city.id) - Number(b.city_id === city.id))) if (d.date) byDate.set(d.date.slice(0, 10), d);
  return dates.map((date) => {
    const day = byDate.get(date) ?? null;
    return { date, day, stops: day ? (counts.get(day.id) ?? 0) : 0, travel: travelDayFor(city.id, date, travel) };
  });
}

export type NextStop = { dayId: string; tripCountryId: string; dayNumber: number; time: string | null; title: string };

/**
 * "Next stop: 10:30 · VDNKh (Day 4)": the next open stop of the stay with a start time, from today on.
 * Only while the trip is upcoming or under way; a finished trip has no next stop.
 */
export function nextStop(rows: StayDayRow[], items: ItineraryItem[], tripStatus: string, today: string): NextStop | null {
  if (tripStatus !== "planning" && tripStatus !== "ongoing") return null;
  const open = items.filter((i) => !i.done && i.start_time);
  const days = rows.flatMap((r) => (r.day && (!r.date || r.date >= today) ? [r.day] : []));
  const candidates = days.flatMap((d) => open.filter((i) => i.day_id === d.id).map((i) => ({ d, i })));
  candidates.sort((a, b) => (a.d.date ?? "").localeCompare(b.d.date ?? "") || a.i.start_time!.localeCompare(b.i.start_time!));
  const first = candidates[0];
  return first ? { dayId: first.d.id, tripCountryId: first.d.trip_country_id, dayNumber: first.d.day_number, time: first.i.start_time!.slice(0, 5), title: first.i.title } : null;
}

/* ------------------------------------------------------------------ */
/* Scheduled and unscheduled places */
/* ------------------------------------------------------------------ */

/** Itinerary day numbers each place is planned on, in order. */
export function placeDays(items: Pick<ItineraryItem, "day_id" | "place_id">[], days: Pick<ItineraryDay, "id" | "day_number">[]): Map<string, number[]> {
  const number = new Map(days.map((d) => [d.id, d.day_number]));
  const out = new Map<string, number[]>();
  for (const i of items) {
    const n = i.place_id ? number.get(i.day_id) : undefined;
    if (!i.place_id || n === undefined) continue;
    const list = out.get(i.place_id) ?? [];
    if (!list.includes(n)) list.push(n);
    out.set(i.place_id, list.sort((a, b) => a - b));
  }
  return out;
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * The start time for a place added to a day: after the last stop (its end, or an hour after its start),
 * rounded up to 30 minutes. An empty day starts at 10:00. Never later than 22:30.
 */
export function defaultSlot(items: Pick<ItineraryItem, "start_time" | "end_time">[]): string {
  let last = -1;
  for (const i of items) {
    if (i.end_time) last = Math.max(last, toMinutes(i.end_time));
    else if (i.start_time) last = Math.max(last, toMinutes(i.start_time) + 60);
  }
  if (last < 0) return "10:00";
  return fromMinutes(Math.min(Math.ceil(last / 30) * 30, 22 * 60 + 30));
}

/* ------------------------------------------------------------------ */
/* Stay */
/* ------------------------------------------------------------------ */

/**
 * The accommodation bookings of a city, in order. A booking is the city's when it names the city, or names
 * no city and starts inside the city's stay within the same country stop.
 */
export function cityStays(bookings: Booking[], city: { id: string; trip_country_id: string; arrive_date: string | null; depart_date: string | null }): Booking[] {
  return bookings
    .filter((b) => isStayBooking(b) && b.status !== "cancelled")
    .filter((b) => {
      if (b.city_id) return b.city_id === city.id;
      if (b.trip_country_id !== city.trip_country_id) return false;
      const start = bookingDate(b.start_at);
      return Boolean(start && city.arrive_date && city.depart_date && start >= city.arrive_date && start < city.depart_date);
    })
    .sort((a, b) => (a.start_at ?? "").localeCompare(b.start_at ?? ""));
}

/** Where a stay booking is: its address line (kept in `to_label`), as a maps search link. */
export function mapsSearchUrl(query: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/* ------------------------------------------------------------------ */
/* Budget */
/* ------------------------------------------------------------------ */

export type CityBudget = {
  estimated: number;
  spent: number;
  cap: number | null;
  /** Estimates per category, biggest first. */
  byCategory: { category: string; total: number }[];
  /** The three biggest estimates or expenses. */
  top: { id: string; title: string; category: string; amount: number; kind: string }[];
  hasAny: boolean;
};

export function cityBudget(expenses: Pick<Expense, "id" | "title" | "category" | "kind" | "amount_base" | "city_id">[], cityId: string, cap: number | null | undefined): CityBudget {
  const own = expenses.filter((e) => e.city_id === cityId);
  const planned = own.filter((e) => e.kind === "planned");
  const sum = (list: typeof own) => list.reduce((s, e) => s + Number(e.amount_base), 0);
  const cats = new Map<string, number>();
  for (const e of planned) cats.set(e.category, (cats.get(e.category) ?? 0) + Number(e.amount_base));
  return {
    estimated: sum(planned),
    spent: sum(own.filter((e) => e.kind === "actual")),
    cap: cap != null && Number(cap) > 0 ? Number(cap) : null,
    byCategory: [...cats].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total),
    top: [...own]
      .sort((a, b) => Number(b.amount_base) - Number(a.amount_base))
      .slice(0, 3)
      .map((e) => ({ id: e.id, title: e.title || e.category, category: e.category, amount: Number(e.amount_base), kind: e.kind })),
    hasAny: own.length > 0,
  };
}

/* ------------------------------------------------------------------ */
/* Forecast and local time */
/* ------------------------------------------------------------------ */

/** Days before arrival from which the forecast replaces the typical climate. Open-Meteo reaches 16 days. */
export const FORECAST_LEAD_DAYS = 14;

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/** The forecast is shown when the stay starts within 14 days, or is under way. A finished stay has none. */
export function forecastOn(arrive: string | null | undefined, depart: string | null | undefined, today: string): boolean {
  const start = arrive ?? depart;
  const end = depart ?? arrive;
  if (!start || !end) return false;
  if (end < today) return false;
  return dayDiff(start, today) <= FORECAST_LEAD_DAYS;
}

/** The forecast days that fall inside the stay (the forecast only reaches so far ahead). */
export function forecastForStay<T extends { date: string }>(days: T[], arrive: string | null | undefined, depart: string | null | undefined): T[] {
  const start = arrive ?? depart;
  const end = depart ?? arrive;
  if (!start || !end) return [];
  return days.filter((d) => d.date >= start && d.date <= end);
}

/** "14:32 local · −1 h" next to home. Without a zone for the city there is nothing to say. */
export function localTimeLine(tz: string | null | undefined, homeTz: string | null | undefined, homeName: string, now: Date): string | null {
  if (!tz) return null;
  const time = formatLocalTime(tz, now);
  if (!homeTz) return tr("cities.detail.localTime", { time });
  const diff = (offsetMinutesAt(tz, now) - offsetMinutesAt(homeTz, now)) / 60;
  return diff === 0 ? tr("cities.detail.localTimeSame", { time, home: homeName }) : tr("cities.detail.localTimeDiff", { time, diff: hourDiffText(diff) });
}

/** "−1 h", "+2 h", "+5 h 30 m". */
export function hourDiffText(hours: number) {
  const abs = Math.abs(hours);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return `${hours < 0 ? "−" : "+"}${h} h${m ? ` ${m} m` : ""}`;
}

/* ------------------------------------------------------------------ */
/* Map */
/* ------------------------------------------------------------------ */

/** One colour per itinerary day, repeating after eight. Places not on any day are grey. */
export const DAY_COLORS = ["#E8532F", "#0E7C7B", "#4B7BA8", "#9B5DE5", "#D9822B", "#C46A9A", "#2E9E5B", "#5A6B8C"] as const;
export const UNSCHEDULED_COLOR = "#9AA0A8";
export const dayColor = (dayNumber: number) => DAY_COLORS[(Math.max(1, dayNumber) - 1) % DAY_COLORS.length]!;

/** A day a place can be put on: the rows of "Days here" that have an itinerary day. */
export type DayOption = { id: string; dayNumber: number; date: string | null; label: string };

export function dayOptions(rows: StayDayRow[]): DayOption[] {
  return rows.flatMap((r) => (r.day ? [{ id: r.day.id, dayNumber: r.day.day_number, date: r.date, label: tr("trips.countdown.day", { day: r.day.day_number }) }] : []));
}

/* ------------------------------------------------------------------ */
/* Missing stay */
/* ------------------------------------------------------------------ */

/** Cities with at least one night still to come and no accommodation booked: what Heads-up lists. */
export function citiesWithoutStay<C extends { id: string; name: string; trip_country_id: string; arrive_date: string | null; depart_date: string | null }>(cities: C[], bookings: Booking[], today: string): C[] {
  return cities.filter((c) => c.arrive_date && c.depart_date && c.depart_date > c.arrive_date && c.depart_date > today && cityStays(bookings, c).length === 0);
}
