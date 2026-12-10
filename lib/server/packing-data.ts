import "server-only";
import { loadGraph } from "@/lib/data";
import { countryName } from "@/lib/countries";
import { mergeCountryInfo } from "@/lib/country-info";
import { countryTabHref } from "@/lib/country-tabs";
import { daysBetween, todayIso } from "@/lib/dates";
import { parseChecklist } from "@/lib/entry";
import { extrasOf as bookingExtras, liveBookings } from "@/lib/booking-model";
import { isPlanShare } from "@/lib/share";
import { isPackingShare, parsePackingShareConfig, type PackingShareConfig } from "@/lib/packing-share";
import { DEFAULT_BAGS, parseAllowanceKg, parsePrefs, type PackingPrefs } from "@/lib/packing";
import { parseConditions, parseTemplateItems, tripTypesOf, type Template, type TripType } from "@/lib/packing-templates";
import type { Destination } from "@/lib/packing-suggestions";
import { isMissing } from "@/lib/server/packing-rows";
import { tripDates } from "@/lib/trip-checks";
import type { Scope } from "@/lib/scope";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { PackingBag, PackingItem } from "@/lib/types";

export type PackingTrip = {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  days: number | null;
  status: string;
  prefs: PackingPrefs;
  tripTypes: TripType[];
};

export type PackingBooking = { id: string; title: string; type: string; start: string | null; baggage: string | null; allowanceKg: number | null };
export type PackingDestination = Destination & { href: string; cashCurrency: string | null };
export type PackingStop = { name: string; lat: number; lng: number; arrive: string | null; depart: string | null };

export type PackingPageData = {
  trip: PackingTrip;
  /** Each trip once, with its item count. Dream trips are flagged so the menu can put them last. */
  trips: { id: string; title: string; dream: boolean; count: number }[];
  items: PackingItem[];
  templates: Template[];
  /** null: the bags table doesn't exist yet (023 not run). */
  bags: PackingBag[] | null;
  bookings: PackingBooking[];
  documents: { id: string; title: string }[];
  destinations: PackingDestination[];
  stops: PackingStop[];
  entry: { key: string | null; label: string; country: string }[];
  home: { name: string; plugs: string[] };
  /** Has the trip got shopping estimates in its budget (for "Souvenirs" in return packing). */
  shopping: boolean;
  share: { token: string; config: PackingShareConfig } | null;
  /** 023_packing.sql has run. */
  ready: boolean;
  today: string;
};

/** Everything the Packing page needs for one trip. Missing tables and columns degrade, never throw. */
export async function loadPackingData(supabase: ServerSupabase, scope: Scope, tripId: string): Promise<PackingPageData | null> {
  const trip = scope.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const today = todayIso();
  const g = await loadGraph(supabase, scope.trips, [trip.id], { bookings: true, packing: true, entries: true, documents: true, covers: "none" });

  const codes = Array.from(new Set(g.countries.map((c) => c.country_code.trim())));
  const homeCode = (scope.settings?.passport_country ?? "AZ").trim().toUpperCase();
  const [templates, bagsRes, overrides, shares, counts, shopping, probe] = await Promise.all([
    supabase.from("packing_templates").select("*").order("created_at", { ascending: false }),
    supabase.from("packing_bags").select("*").eq("trip_id", trip.id).order("order_index"),
    supabase.from("country_info_overrides").select("*").in("country_code", [...codes, homeCode]),
    supabase.from("shares").select("token, config").eq("kind", "trip").eq("target_id", trip.id).is("revoked_at", null).order("created_at", { ascending: false }),
    supabase.from("packing_items").select("trip_id"),
    supabase.from("expenses").select("id").eq("trip_id", trip.id).eq("category", "shopping").limit(1),
    // An empty list can't show whether 023 ran; one column read can.
    supabase.from("packing_items").select("quantity").limit(1),
  ]);

  let bags: PackingBag[] | null = bagsRes.error ? (isMissing(bagsRes.error) ? null : []) : bagsRes.data;
  const live = liveBookings(g.bookings);
  // The usual three bags, made the first time a trip's list is opened. The checked bag goes against the first flight.
  if (bags && !bags.length) {
    const flight = live.filter((b) => b.type === "flight").sort((a, b) => (a.start_at ?? "~").localeCompare(b.start_at ?? "~"))[0];
    const made = await supabase
      .from("packing_bags")
      .insert(DEFAULT_BAGS.map((b, i) => ({ trip_id: trip.id, name: b.name, kind: b.kind, order_index: i, booking_id: b.kind === "checked" ? (flight?.id ?? null) : null })))
      .select("*");
    bags = made.data ? [...made.data].sort((a, b) => a.order_index - b.order_index) : [];
  }

  const info = (code: string) => mergeCountryInfo(code, overrides.data?.find((o) => o.country_code === code));
  const destinations: PackingDestination[] = [];
  for (const c of g.countries) {
    const code = c.country_code.trim();
    if (destinations.some((d) => d.code === code)) continue;
    const m = info(code);
    const cards = m.payments_cards.value?.trim().toLowerCase();
    destinations.push({
      code,
      name: countryName(code),
      plugs: m.plugs.value ?? [],
      cards: cards === "yes" || cards === "limited" || cards === "no" ? cards : null,
      cashCurrency: m.payments_cash_currency.value,
      href: countryTabHref(c.id, "essentials"),
    });
  }

  const span = tripDates(trip, g.countries);
  const days = span.departure && span.end ? daysBetween(span.departure, span.end) : null;
  const tally = new Map<string, number>();
  for (const r of counts.data ?? []) tally.set(r.trip_id, (tally.get(r.trip_id) ?? 0) + 1);
  const live023 = !probe.error;
  const share = (shares.data ?? []).find((s) => isPlanShare(s.config) && isPackingShare(s.config));

  return {
    trip: {
      id: trip.id,
      title: trip.title,
      start: span.departure,
      end: span.end,
      days,
      status: trip.status,
      prefs: parsePrefs(trip.packing_prefs),
      tripTypes: tripTypesOf({ travellers: trip.travellers ?? null, days, countries: destinations.length }),
    },
    trips: scope.trips.map((t) => ({ id: t.id, title: t.title, dream: t.status === "dreaming", count: tally.get(t.id) ?? 0 })),
    items: g.packing,
    templates: (templates.data ?? []).map((t) => ({ id: t.id, name: t.name, items: parseTemplateItems(t.items), conditions: parseConditions(t.conditions) })),
    bags,
    bookings: live
      .map((b) => {
        const d = bookingExtras(b).details;
        return { id: b.id, title: b.title, type: b.type, start: b.start_at, baggage: d.baggage ?? null, allowanceKg: d.baggage_kg ?? parseAllowanceKg(d.baggage) };
      })
      .sort((a, b) => (a.start ?? "~").localeCompare(b.start ?? "~")),
    documents: g.documents.filter((d) => d.trip_id === trip.id).map((d) => ({ id: d.id, title: d.title })),
    destinations,
    stops: g.cities.filter((c) => c.lat != null && c.lng != null).map((c) => ({ name: c.name, lat: c.lat!, lng: c.lng!, arrive: c.arrive_date, depart: c.depart_date })),
    entry: g.entries.flatMap((e) => {
      const country = countryName(e.country_code.trim());
      return parseChecklist(e.checklist).map((i) => ({ key: i.id.startsWith("starter-") ? i.id.slice(8) : null, label: i.label, country }));
    }),
    home: { name: countryName(homeCode), plugs: info(homeCode).plugs.value ?? [] },
    shopping: Boolean(shopping.data?.length),
    share: share ? { token: share.token, config: parsePackingShareConfig(share.config) } : null,
    ready: live023,
    today,
  };
}
