/**
 * What a booking card shows beyond the row: the zone of each end, the place it belongs to, the duration
 * noted on its route leg, its attachments, and its cost in the base currency. Built on the server.
 * Pure: the lookups come in through PlaceCtx, so the dev preview and tests build it the same way.
 */
import { bookingGroup } from "@/lib/booking-model";
import { derivePlace, zonesOf, type PlaceCtx, type Zones } from "@/lib/booking-place";
import { noteMinutes } from "@/lib/booking-time";
import { rateToBase, round2, type FxRates } from "@/lib/money";
import type { Booking } from "@/lib/types";

export type AttachmentView = { id: string; title: string; type: string; hasFile: boolean };

export type BookingView = {
  booking: Booking;
  zones: Zones;
  place: { countryId: string | null; flag: string | null; country: string | null; city: string | null; cityId: string | null };
  fromCity: string | null;
  /** Minutes noted on the route leg ("~2.5h"), to check the times against. */
  expected: number | null;
  attachments: AttachmentView[];
  /** The cost in the base currency, when it is in another one and a rate is known. */
  base: { amount: number; currency: string; rateDate: string | null; stale: boolean } | null;
};

export type ViewInput = {
  bookings: Booking[];
  ctx: PlaceCtx;
  /** The transport note of the leg into a city or country ("~2.5h by plane"). */
  legNote?: (cityId: string | null, tripCountryId: string | null) => string | null;
  documents: { id: string; title: string; type: string; file_path: string | null }[];
  /** booking id → document ids (022). The old single document_id is used when a booking has none. */
  attachments: Map<string, string[]>;
  rates: FxRates | null;
  baseCurrency: string;
};

export function buildBookingViews({ bookings, ctx, legNote, documents, attachments, rates, baseCurrency }: ViewInput): BookingView[] {
  const docById = new Map(documents.map((d) => [d.id, d]));
  return bookings.map((b) => {
    const derived = derivePlace(b, ctx);
    const countryId = derived.trip_country_id;
    const country = countryId ? ctx.countries.find((c) => c.id === countryId) : undefined;
    const city = derived.city_id ? ctx.cities.find((c) => c.id === derived.city_id) : undefined;
    const ids = attachments.get(b.id) ?? (b.document_id ? [b.document_id] : []);
    const cost = b.cost != null ? Number(b.cost) : null;
    const currency = b.currency ?? baseCurrency;
    const rate = cost != null && currency !== baseCurrency ? rateToBase(rates, currency) : null;
    return {
      booking: b,
      zones: zonesOf(b, ctx),
      place: { countryId: countryId, flag: country?.flag ?? null, country: country?.name ?? null, city: city?.name ?? null, cityId: city?.id ?? null },
      fromCity: derived.from_city,
      expected: bookingGroup(b.type) === "transport" ? noteMinutes(legNote?.(derived.city_id, countryId) ?? null) : null,
      attachments: ids.flatMap((id) => {
        const d = docById.get(id);
        return d ? [{ id: d.id, title: d.title, type: d.type, hasFile: Boolean(d.file_path) }] : [];
      }),
      base: rate != null && cost != null ? { amount: round2(cost * rate), currency: baseCurrency, rateDate: rates?.updatedAt ?? null, stale: Boolean(rates?.stale) } : null,
    };
  });
}

/** The cost that counts in totals, in the base currency: never a cancelled booking's. */
export function baseCost(v: Pick<BookingView, "booking" | "base">, baseCurrency: string): number | null {
  if (v.booking.status === "cancelled" || v.booking.cost == null) return null;
  if (!v.booking.currency || v.booking.currency === baseCurrency) return Number(v.booking.cost);
  return v.base?.amount ?? null;
}
