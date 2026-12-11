import { tr } from "@/lib/i18n";
/**
 * Reading a pasted booking confirmation: the JSON the AI returns (validated with zod), a regex fallback
 * for the PNR, IATA codes, flight number and dates when AI is unavailable, and the form fields both become.
 * Pure: server, browser and tests.
 */
import { z } from "zod";
import { BOOKING_TYPES, type BookingType } from "@/lib/types";

const s = (max: number) => z.string().max(max).nullable();
/** Local date-time as written on the confirmation, "2027-02-14T08:05" (no zone), or a date "2027-02-14". */
const local = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, { error: () => tr("errors.server.bookingParse.useYyyyMmDdOr") })
  .nullable();

export const parsedBookingSchema = z.object({
  type: z.enum(BOOKING_TYPES).nullable(),
  carrier: s(120).describe("Airline, rail or bus operator, rental company or tour provider"),
  number: s(40).describe("Flight or train number, e.g. J2 8015"),
  from: s(120).describe("Departure IATA airport code when it is a flight, else the station or place name"),
  to: s(120).describe("Arrival IATA airport code when it is a flight, else the station or place name"),
  depart: local.describe("Local departure date-time at the departure place"),
  arrive: local.describe("Local arrival date-time at the arrival place"),
  pnr: s(40).describe("Booking reference, PNR, confirmation or ticket number"),
  cost: z.number().nonnegative().nullable(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .describe("ISO 4217 code, e.g. AZN, RUB, EUR"),
  property_name: s(160).describe("Hotel, hostel or apartment name"),
  address: s(300),
  check_in: local,
  check_out: local,
  seat: s(40),
  terminal_from: s(20),
  terminal_to: s(20),
  baggage: s(120),
  room_type: s(120),
  guests: z.number().int().min(0).max(99).nullable(),
});
export type ParsedBooking = z.infer<typeof parsedBookingSchema>;

export const PARSE_INSTRUCTIONS =
  "Read this travel booking confirmation (flight, train, bus, ferry, hotel, rental car or tour) and return its details. If it holds several segments, return the first one. Times are local at each place, exactly as printed; never convert time zones. For flights, from/to are the 3-letter IATA codes when shown. Use null for anything not present.";

export const MAX_PARSE_CHARS = 20_000;

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
const pad = (n: string | number) => String(n).padStart(2, "0");

/** Every date (with a time right after it, when there is one) in reading order, as "YYYY-MM-DD[THH:MM]". */
export function datesIn(text: string): string[] {
  const out: { at: number; value: string }[] = [];
  const time = (rest: string) => rest.match(/^[\s,]*(?:at\s*)?(\d{1,2})[:.h](\d{2})/i);
  const push = (at: number, end: number, y: string, m: string, d: string) => {
    if (+m < 1 || +m > 12 || +d < 1 || +d > 31) return;
    const t = time(text.slice(end, end + 20));
    out.push({ at, value: `${y}-${pad(m)}-${pad(d)}${t ? `T${pad(t[1]!)}:${t[2]}` : ""}` });
  };
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/g)) {
    if (m[4]) out.push({ at: m.index!, value: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` });
    else push(m.index!, m.index! + m[0].length, m[1]!, m[2]!, m[3]!);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/g)) push(m.index!, m.index! + m[0].length, m[3]!, m[2]!, m[1]!);
  for (const m of text.matchAll(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(\d{4})\b/gi)) push(m.index!, m.index! + m[0].length, m[3]!, MONTHS[m[2]!.toLowerCase()]!, m[1]!);
  for (const m of text.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s*(\d{4})\b/gi)) push(m.index!, m.index! + m[0].length, m[3]!, MONTHS[m[1]!.toLowerCase()]!, m[2]!);
  return out.sort((a, b) => a.at - b.at).map((x) => x.value);
}

/** What plain patterns can find without AI: the reference, airport codes, flight number and dates. */
export function regexParse(text: string): Partial<ParsedBooking> {
  const out: Partial<ParsedBooking> = {};
  // The label in any case; the code itself in capitals with a digit or 6 letters, on the same line.
  for (const m of text.matchAll(/(?:PNR|booking[ \t]*(?:reference|ref\.?|code|number)|confirmation[ \t]*(?:number|code|no\.?|#)?|reservation[ \t]*(?:code|number)|ticket[ \t]*(?:number|no\.?))[ \t]*[:#-]?[ \t]*([A-Za-z0-9]{5,14})\b/gi)) {
    const code = m[1]!;
    if (code === code.toUpperCase() && (/\d/.test(code) || code.length === 6)) {
      out.pnr = code;
      break;
    }
  }
  const route = text.match(/\b([A-Z]{3})\s*(?:→|->|–|—|-|to)\s*([A-Z]{3})\b/) ?? text.match(/\(([A-Z]{3})\)[\s\S]{1,120}?\(([A-Z]{3})\)/);
  if (route) {
    out.from = route[1]!;
    out.to = route[2]!;
  }
  const flight = text.match(/\b(?:flight|рейс)\s*(?:no\.?|number|#)?\s*:?\s*([A-Z0-9]{2})\s?(\d{1,4}[A-Z]?)\b/i) ?? text.match(/\b(J2|TK|SU|PC|W6|QR|EK|FZ|[A-Z]{2})\s?(\d{2,4})\b/);
  if (flight) out.number = `${flight[1]!.toUpperCase()} ${flight[2]}`;
  const dates = datesIn(text);
  if (dates[0]) out.depart = dates[0];
  if (dates[1]) out.arrive = dates[1];
  if (out.from && out.to && /^[A-Z]{3}$/.test(out.from)) out.type = "flight";
  return out;
}

/** The fields filled in, for "auto-filled" markers. */
export const filledKeys = (p: Partial<ParsedBooking>) => (Object.keys(p) as (keyof ParsedBooking)[]).filter((k) => p[k] != null && p[k] !== "");

export const isBookingType = (t: string | null | undefined): t is BookingType => Boolean(t && (BOOKING_TYPES as readonly string[]).includes(t));
