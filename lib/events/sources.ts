/**
 * Outside event sources, as pure functions: Nager.Date public holidays and the Ticketmaster Discovery API.
 * The fetching and caching live in lib/server/events.ts.
 */
import { z } from "zod";
import { placeOnDate } from "@/lib/stay";
import type { EventCategory } from "@/lib/events/model";

/* ------------------------------------------------------------------ Nager.Date */

export const NAGER_BASE = "https://date.nager.at/api/v3";
export const HOLIDAY_CACHE_DAYS = 30;

export const nagerUrl = (year: number, countryCode: string) => `${NAGER_BASE}/PublicHolidays/${year}/${countryCode.toUpperCase()}`;

export const nagerHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  localName: z.string().nullish(),
  name: z.string(),
  countryCode: z.string(),
  global: z.boolean().nullish(),
  counties: z.array(z.string()).nullish(),
  types: z.array(z.string()).nullish(),
});
export type NagerHoliday = z.infer<typeof nagerHolidaySchema>;

/** Nationwide public holidays only: regional ones, bank holidays and observances are left out. */
export function nationwide(list: NagerHoliday[]) {
  return list.filter((h) => h.global !== false && !h.counties?.length && (!h.types?.length || h.types.includes("Public")));
}

export function yearsBetween(start: string, end: string) {
  const a = Number(start.slice(0, 4));
  const b = Number(end.slice(0, 4));
  return Array.from({ length: Math.max(0, b - a) + 1 }, (_, i) => a + i);
}

export type HolidayStop = { tripCountryId: string; tripId: string; countryCode: string; arrive: string | null; depart: string | null };
export type HolidayCity = { id: string; trip_country_id: string; arrive_date: string | null; depart_date: string | null };

export type HolidayEventRow = {
  title: string;
  category: "holiday";
  start_date: string;
  country_code: string;
  trip_id: string;
  city_id: string | null;
  source: "holiday";
  source_ref: string;
  notes: string | null;
};

/**
 * The public holidays that fall within a trip's country stops, as event rows: one per stop and date, in the city
 * I'm in that day (when known). `holidays` holds each country+year's list ("RU:2027").
 */
export function holidayEvents(stops: HolidayStop[], cities: HolidayCity[], holidays: Map<string, NagerHoliday[]>): HolidayEventRow[] {
  const out: HolidayEventRow[] = [];
  const countries = stops.map((s) => ({ id: s.tripCountryId, trip_id: s.tripId, arrive_date: s.arrive, depart_date: s.depart }));
  for (const s of stops) {
    if (!s.arrive || !s.depart) continue;
    const seen = new Set<string>();
    for (const year of yearsBetween(s.arrive, s.depart)) {
      for (const h of nationwide(holidays.get(`${s.countryCode.toUpperCase()}:${year}`) ?? [])) {
        if (h.date < s.arrive || h.date > s.depart || seen.has(`${h.date}:${h.name}`)) continue;
        seen.add(`${h.date}:${h.name}`);
        const where = placeOnDate(h.date, s.tripId, countries, cities).options.find((o) => o.countryId === s.tripCountryId);
        out.push({
          title: h.name,
          category: "holiday",
          start_date: h.date,
          country_code: s.countryCode.toUpperCase(),
          trip_id: s.tripId,
          city_id: where?.cityId ?? null,
          source: "holiday",
          source_ref: `${s.tripId}:${s.countryCode.toUpperCase()}:${h.date}:${h.name}`.slice(0, 300),
          notes: h.localName && h.localName !== h.name ? h.localName : null,
        });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Ticketmaster */

export const TICKETMASTER_CACHE_HOURS = 12;
export const TICKETMASTER_RADIUS_KM = 30;

export function ticketmasterUrl(a: { key: string; lat: number; lng: number; start: string; end: string; page?: number }) {
  const url = new URL("https://app.ticketmaster.com/discovery/v2/events.json");
  url.searchParams.set("apikey", a.key);
  url.searchParams.set("latlong", `${a.lat.toFixed(4)},${a.lng.toFixed(4)}`);
  url.searchParams.set("radius", String(TICKETMASTER_RADIUS_KM));
  url.searchParams.set("unit", "km");
  url.searchParams.set("startDateTime", `${a.start}T00:00:00Z`);
  url.searchParams.set("endDateTime", `${a.end}T23:59:59Z`);
  url.searchParams.set("classificationName", "music,sports,arts & theatre,family");
  url.searchParams.set("size", "100");
  url.searchParams.set("sort", "date,asc");
  url.searchParams.set("locale", "*");
  if (a.page) url.searchParams.set("page", String(a.page));
  return url;
}

const tmEventSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().nullish(),
  dates: z.object({ start: z.object({ localDate: z.string().nullish(), localTime: z.string().nullish(), dateTBD: z.boolean().nullish() }).nullish(), end: z.object({ localDate: z.string().nullish(), localTime: z.string().nullish() }).nullish(), timezone: z.string().nullish() }).nullish(),
  classifications: z.array(z.object({ segment: z.object({ name: z.string().nullish() }).nullish(), genre: z.object({ name: z.string().nullish() }).nullish() })).nullish(),
  priceRanges: z.array(z.object({ min: z.number().nullish(), currency: z.string().nullish() })).nullish(),
  _embedded: z.object({ venues: z.array(z.object({ name: z.string().nullish() })).nullish() }).nullish(),
});
export const tmResponseSchema = z.object({ _embedded: z.object({ events: z.array(tmEventSchema) }).nullish(), page: z.object({ totalPages: z.number().nullish() }).nullish() });

export type TmEventRow = {
  title: string;
  category: EventCategory;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  tz: string | null;
  venue: string | null;
  url: string | null;
  price: number | null;
  currency: string | null;
  source: "ticketmaster";
  source_ref: string;
};

export function tmCategory(segment: string | null | undefined, genre: string | null | undefined, name: string): EventCategory {
  if (/festival|fest\b/i.test(name) || /festival/i.test(genre ?? "")) return "festival";
  const s = (segment ?? "").toLowerCase();
  if (s === "music") return "concert";
  if (s === "sports") return "sport";
  if (s === "arts & theatre") return /exhibit|museum|gallery/i.test(`${genre} ${name}`) ? "exhibition" : "other";
  if (/market|fair\b/i.test(name)) return "market";
  return "other";
}

/** Ticketmaster events as event rows (dated ones only), deduplicated by their id. */
export function mapTicketmaster(json: unknown): TmEventRow[] {
  const parsed = tmResponseSchema.safeParse(json);
  if (!parsed.success) return [];
  const seen = new Set<string>();
  const out: TmEventRow[] = [];
  for (const e of parsed.data._embedded?.events ?? []) {
    const date = e.dates?.start?.localDate;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || seen.has(e.id)) continue;
    seen.add(e.id);
    const c = e.classifications?.[0];
    const price = e.priceRanges?.find((p) => typeof p.min === "number");
    const time = e.dates?.start?.localTime && !e.dates.start.dateTBD ? e.dates.start.localTime.slice(0, 5) : null;
    const end = e.dates?.end?.localDate && /^\d{4}-\d{2}-\d{2}$/.test(e.dates.end.localDate) && e.dates.end.localDate > date ? e.dates.end.localDate : null;
    out.push({
      title: e.name.slice(0, 200),
      category: tmCategory(c?.segment?.name, c?.genre?.name, e.name),
      start_date: date,
      end_date: end,
      start_time: time,
      tz: e.dates?.timezone ?? null,
      venue: e._embedded?.venues?.[0]?.name?.slice(0, 200) ?? null,
      url: e.url && /^https:\/\//.test(e.url) ? e.url : null,
      price: price?.min ?? null,
      currency: price?.currency?.toUpperCase() ?? null,
      source: "ticketmaster",
      source_ref: e.id,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ AI-found events */

export const aiEventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(["festival", "concert", "sport", "exhibition", "market", "other"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  venue: z.string().trim().max(200).nullable(),
  price: z.number().min(0).nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).nullable(),
  sources: z.array(z.string().url()).min(1).max(5),
});
export const aiEventsSchema = z.object({ events: z.array(aiEventSchema).max(20) });
export type AiEvent = z.infer<typeof aiEventSchema>;

const sameLink = (a: string, b: string) => {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.hostname.replace(/^www\./, "") === y.hostname.replace(/^www\./, "") && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
};

/**
 * Keeps only AI events backed by a page the search actually returned, and inside the stay's dates. Their sources
 * are narrowed to those pages: a link the model made up never reaches the screen.
 */
export function verifiedAiEvents(events: AiEvent[], searched: { url: string; title: string | null }[], range: { start: string; end: string }) {
  return events.flatMap((e) => {
    const sources = searched.filter((s) => e.sources.some((u) => sameLink(u, s.url)));
    const end = e.end_date && e.end_date >= e.start_date ? e.end_date : null;
    if (!sources.length || (end ?? e.start_date) < range.start || e.start_date > range.end) return [];
    return [{ ...e, end_date: end, sources: sources.slice(0, 3) }];
  });
}
