import { tr } from "@/lib/i18n";
import { z } from "zod";
import { tripProgress } from "@/lib/trip-progress";
import { effectiveTripStatus, withEffectiveStatus } from "@/lib/trip-status";
import { countryFlag, countryName } from "@/lib/countries";
import { summarizeBudget } from "@/lib/budget";
import { buildModel, computeStats, DEFAULT_HOME, type StatsInput, type StatsLeg } from "@/lib/stats";
import { distanceKm } from "@/lib/geo";
import { rateToBase } from "@/lib/money";
import type { CountryVM } from "@/lib/data";
import type { Expense, Trip } from "@/lib/types";
import { defineTool, read, type ToolCtx } from "./types";

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T;
}

const TRIP_COLS = "id, title, status, start_date, end_date, total_budget";
const TC_COLS = "id, trip_id, country_code, order_index, status, arrive_date, depart_date, budget";
const CITY_COLS = "id, trip_country_id, name, lat, lng, arrive_date, depart_date, timezone, status, order_index";

async function tripStructure(ctx: ToolCtx, tripId: string) {
  const trip = must(await ctx.db.from("trips").select(TRIP_COLS).eq("id", tripId).maybeSingle()) as Pick<Trip, "id" | "title" | "status" | "start_date" | "end_date" | "total_budget"> | null;
  if (!trip || !("id" in trip)) throw new Error("Trip not found.");
  const countries = must(await ctx.db.from("trip_countries").select(TC_COLS).eq("trip_id", tripId).order("order_index"));
  const tcIds = countries.map((c) => c.id);
  const cities = tcIds.length ? must(await ctx.db.from("cities").select(CITY_COLS).in("trip_country_id", tcIds).order("order_index")) : [];
  return { trip, countries, cities };
}

const countryOut = (c: { id: string; country_code: string; arrive_date: string | null; depart_date: string | null; status: string }) => ({
  id: c.id,
  code: c.country_code.trim(),
  name: countryName(c.country_code.trim()),
  arrive: c.arrive_date,
  depart: c.depart_date,
  status: c.status,
});

async function cityById(ctx: ToolCtx, cityId: string) {
  const { data, error } = await ctx.db.from("cities").select(CITY_COLS).eq("id", cityId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("City not found.");
  return data;
}

export const readTools = [
  defineTool({
    name: "get_current_context",
    kind: "read",
    description: "Today's date, the home and current time zones, the trip selected in the sidebar, and the page the user is looking at (with ids). Call this first when dates, 'today', 'this day' or 'here' matter.",
    input: z.object({}),
    handler: async (_i, ctx) =>
      read({
        today: ctx.today,
        now: ctx.client?.now ?? new Date().toISOString(),
        currentTimeZone: ctx.client?.timeZone ?? null,
        homeTimeZone: ctx.settings?.home_timezone ?? null,
        homeCity: ctx.settings?.home_city ?? null,
        baseCurrency: ctx.settings?.base_currency ?? "USD",
        page: ctx.page,
      }),
  }),

  defineTool({
    name: "list_trips",
    kind: "read",
    description: "List the user's trips with dates and status. Dream trips (status 'dreaming') are excluded unless include_dream is true.",
    input: z.object({ status: z.enum(["planning", "ongoing", "completed", "dreaming"]).optional(), include_dream: z.boolean().default(false) }),
    handler: async (i, ctx) => {
      const q = ctx.db.from("trips").select(TRIP_COLS).order("start_date", { ascending: true, nullsFirst: false });
      // The status follows the dates, so it is filtered after it is worked out, not in the query.
      const trips = withEffectiveStatus(must(await q), ctx.today).filter((t) => (!i.status || t.status === i.status) && (i.include_dream || i.status === "dreaming" || t.status !== "dreaming"));
      return read(trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start: t.start_date, end: t.end_date, isDream: t.status === "dreaming" })));
    },
  }),

  defineTool({
    name: "get_trip_overview",
    kind: "read",
    description: "One trip: dates, countries, cities, planning progress, budget summary and the next upcoming booking.",
    input: z.object({ tripId: uuid }),
    handler: async (i, ctx) => {
      const { trip, countries, cities } = await tripStructure(ctx, i.tripId);
      const tcIds = countries.map((c) => c.id);
      const [expenses, bookings, days] = await Promise.all([
        ctx.db.from("expenses").select("kind, amount_base").eq("trip_id", trip.id).then(must),
        ctx.db.from("bookings").select("id, type, title, start_at, status").eq("trip_id", trip.id).gte("start_at", ctx.today).order("start_at").limit(1).then(must),
        tcIds.length ? ctx.db.from("itinerary_days").select("trip_country_id, date").in("trip_country_id", tcIds).then(must) : Promise.resolve([] as { trip_country_id: string; date: string | null }[]),
      ]);
      // The same planning checks as "Next steps". Booking, packing and document steps are left out: documents are private.
      const checks = tripProgress({
        today: ctx.today,
        trip: { ...trip, status: "dreaming" },
        countries: countries.map((c) => ({ ...c, name: countryName(c.country_code.trim()), flag: countryFlag(c.country_code.trim()) })),
        cities,
        days,
        expenses,
        bookings: [],
        packing: [],
        documents: [],
        legs: [],
      }).steps;
      const spent = expenses.filter((e) => e.kind === "actual").reduce((s, e) => s + Number(e.amount_base), 0);
      const planned = expenses.filter((e) => e.kind === "planned").reduce((s, e) => s + Number(e.amount_base), 0);
      return read({
        trip: { id: trip.id, title: trip.title, status: effectiveTripStatus(trip, ctx.today), start: trip.start_date, end: trip.end_date, isDream: trip.status === "dreaming" },
        countries: countries.map(countryOut),
        cities: cities.map((c) => ({ id: c.id, name: c.name, tripCountryId: c.trip_country_id, arrive: c.arrive_date, depart: c.depart_date })),
        planningSteps: checks.map((c) => ({ step: c.label, state: c.state, detail: c.hint })),
        budget: { currency: ctx.settings?.base_currency ?? "USD", total: Number(trip.total_budget ?? 0) || null, spent, planned },
        nextBooking: bookings[0] ?? null,
      });
    },
  }),

  defineTool({
    name: "get_itinerary",
    kind: "read",
    description: "Itinerary days with their stops (time, end, type, linked place, notes). Filter by date range or city. Returns day and stop ids for proposals.",
    input: z.object({ tripId: uuid, from: isoDate.optional(), to: isoDate.optional(), cityId: uuid.optional() }),
    handler: async (i, ctx) => {
      const { countries, cities } = await tripStructure(ctx, i.tripId);
      const tcIds = countries.map((c) => c.id);
      if (!tcIds.length) return read({ days: [] });
      let q = ctx.db.from("itinerary_days").select("id, trip_country_id, day_number, date, city_id, title, notes").in("trip_country_id", tcIds).order("date", { ascending: true, nullsFirst: false });
      if (i.from) q = q.gte("date", i.from);
      if (i.to) q = q.lte("date", i.to);
      if (i.cityId) q = q.eq("city_id", i.cityId);
      const days = must(await q).slice(0, 40);
      const dayIds = days.map((d) => d.id);
      const items = dayIds.length ? must(await ctx.db.from("itinerary_items").select("id, day_id, title, type, start_time, end_time, place_id, notes, done, order_index").in("day_id", dayIds).order("order_index")) : [];
      const placeIds = [...new Set(items.map((it) => it.place_id).filter(Boolean))] as string[];
      const places = placeIds.length ? must(await ctx.db.from("places").select("id, name, opening_hours").in("id", placeIds)) : [];
      const placeMap = new Map(places.map((p) => [p.id, p]));
      const cityName = new Map(cities.map((c) => [c.id, c.name]));
      const tc = new Map(countries.map((c) => [c.id, countryName(c.country_code.trim())]));
      return read({
        days: days.map((d) => ({
          id: d.id,
          dayNumber: d.day_number,
          date: d.date,
          tripCountryId: d.trip_country_id,
          country: tc.get(d.trip_country_id) ?? null,
          cityId: d.city_id,
          city: d.city_id ? (cityName.get(d.city_id) ?? null) : null,
          title: d.title,
          notes: d.notes,
          stops: items
            .filter((it) => it.day_id === d.id)
            .map((it) => ({ id: it.id, title: it.title, type: it.type, start: it.start_time?.slice(0, 5) ?? null, end: it.end_time?.slice(0, 5) ?? null, place: it.place_id ? { id: it.place_id, name: placeMap.get(it.place_id)?.name ?? null, openingHours: placeMap.get(it.place_id)?.opening_hours ?? null } : null, notes: it.notes, done: it.done })),
        })),
      });
    },
  }),

  defineTool({
    name: "search_places",
    kind: "read",
    description: "Saved places, filtered by trip, city, name query, category or status (want, planned, visited).",
    input: z.object({ tripId: uuid.optional(), cityId: uuid.optional(), query: z.string().max(80).optional(), category: z.string().max(30).optional(), status: z.enum(["want", "planned", "visited"]).optional() }),
    handler: async (i, ctx) => {
      let cityIds: string[] | null = i.cityId ? [i.cityId] : null;
      if (!cityIds && i.tripId) cityIds = (await tripStructure(ctx, i.tripId)).cities.map((c) => c.id);
      let q = ctx.db.from("places").select("id, name, city_id, category, status, lat, lng, address, opening_hours, rating, cost_estimate, cost_currency, notes").order("name").limit(80);
      if (cityIds) q = q.in("city_id", cityIds.length ? cityIds : ["00000000-0000-0000-0000-000000000000"]);
      if (i.query) q = q.ilike("name", `%${i.query.replace(/[%_]/g, "")}%`);
      if (i.category) q = q.eq("category", i.category);
      if (i.status) q = q.eq("status", i.status);
      return read(must(await q).map((p) => ({ ...p, notes: p.notes?.slice(0, 200) ?? null })));
    },
  }),

  defineTool({
    name: "get_bookings",
    kind: "read",
    description: "A trip's bookings (flights, trains, hotels, tours…), optionally by type or only upcoming ones.",
    input: z.object({ tripId: uuid, type: z.string().max(20).optional(), upcoming: z.boolean().optional() }),
    handler: async (i, ctx) => {
      // No document link and no confirmation number: neither is needed to plan.
      let q = ctx.db.from("bookings").select("id, type, title, status, start_at, end_at, from_label, to_label, cost, currency, city_id, trip_country_id").eq("trip_id", i.tripId).order("start_at");
      if (i.type) q = q.eq("type", i.type);
      if (i.upcoming) q = q.gte("start_at", ctx.today);
      return read(must(await q));
    },
  }),

  defineTool({
    name: "get_budget",
    kind: "read",
    description: "A trip's budget in the base currency: total, spent (actual), planned (estimates), unallocated, by category, by country with caps, and today's allowance.",
    input: z.object({ tripId: uuid }),
    handler: async (i, ctx) => {
      const { trip, countries, cities } = await tripStructure(ctx, i.tripId);
      const expenses = must(await ctx.db.from("expenses").select("id, trip_id, trip_country_id, city_id, date, category, kind, amount_base").eq("trip_id", trip.id));
      const vms = countries.map((c) => ({ ...c, name: countryName(c.country_code.trim()), flag: countryFlag(c.country_code.trim()) })) as unknown as CountryVM[];
      const s = summarizeBudget(expenses as unknown as Expense[], [trip as Trip], vms);
      const byCity = cities
        .map((c) => ({ id: c.id, name: c.name, actual: sum(expenses, (e) => e.city_id === c.id && e.kind === "actual"), planned: sum(expenses, (e) => e.city_id === c.id && e.kind === "planned") }))
        .filter((c) => c.actual || c.planned);
      return read({
        currency: ctx.settings?.base_currency ?? "USD",
        total: s.totalBudget,
        spent: round(s.spent),
        planned: round(s.planned),
        committed: round(s.spent + s.planned),
        unallocated: round(s.totalBudget - s.spent - s.planned),
        remaining: round(s.remaining),
        todayAllowance: s.remainingPerDay != null ? round(s.remainingPerDay) : null,
        daysRemaining: s.daysRemaining,
        byCategory: s.byCategory.filter((c) => c.actual || c.planned).map((c) => ({ ...c, actual: round(c.actual), planned: round(c.planned) })),
        byCountry: s.byCountry.map((c) => ({ id: c.id, name: c.name, actual: round(c.actual), planned: round(c.planned), cap: c.cap || null })),
        byCity,
      });
    },
  }),

  defineTool({
    name: "get_expenses",
    kind: "read",
    description: "A trip's expenses (actual spend and planned estimates), filterable by kind, category, country, city and dates. Amounts in the original currency and in the base currency.",
    input: z.object({ tripId: uuid, kind: z.enum(["planned", "actual"]).optional(), category: z.string().max(30).optional(), tripCountryId: uuid.optional(), cityId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() }),
    handler: async (i, ctx) => {
      let q = ctx.db.from("expenses").select("id, date, title, category, kind, amount, currency, amount_base, trip_country_id, city_id, payment_method").eq("trip_id", i.tripId).order("date").limit(200);
      if (i.kind) q = q.eq("kind", i.kind);
      if (i.category) q = q.eq("category", i.category);
      if (i.tripCountryId) q = q.eq("trip_country_id", i.tripCountryId);
      if (i.cityId) q = q.eq("city_id", i.cityId);
      if (i.from) q = q.gte("date", i.from);
      if (i.to) q = q.lte("date", i.to);
      return read({ baseCurrency: ctx.settings?.base_currency ?? "USD", expenses: must(await q) });
    },
  }),

  defineTool({
    name: "get_packing",
    kind: "read",
    description: "A trip's packing list: items with category and packed state. (Atlas has no bags or weights.)",
    input: z.object({ tripId: uuid }),
    handler: async (i, ctx) => {
      const items = must(await ctx.db.from("packing_items").select("id, label, category, packed").eq("trip_id", i.tripId).order("order_index"));
      return read({ total: items.length, packed: items.filter((x) => x.packed).length, items });
    },
  }),

  defineTool({
    name: "get_phrases",
    kind: "read",
    description:
      "Phrases from the owner's shared phrasebook (Language page), per language code (BCP-47, e.g. ru, kk, it). Filter by category or favorites. Each phrase says whether it is verified; AI-written phrases are 'AI · not verified' until the owner checks them. Without a language, lists the languages and phrase counts.",
    input: z.object({ language: z.string().regex(/^[a-z]{2,3}$/).optional(), category: z.string().max(40).optional(), favoritesOnly: z.boolean().optional(), query: z.string().max(80).optional() }),
    handler: async (i, ctx) => {
      if (!i.language) {
        const langs = must(await ctx.db.from("languages").select("code, name, countries"));
        const phrases = must(await ctx.db.from("phrases").select("language"));
        return read(langs.map((l) => ({ code: l.code, name: l.name, countries: l.countries, phrases: phrases.filter((p) => p.language === l.code).length })));
      }
      let q = ctx.db.from("phrases").select("id, english, local_text, transliteration, category, notes, favorite, source, verified").eq("language", i.language).order("created_at").limit(200);
      if (i.category) q = q.eq("category", i.category);
      if (i.favoritesOnly) q = q.eq("favorite", true);
      if (i.query) {
        const s = i.query.replace(/[%_,()]/g, "");
        q = q.or(`english.ilike.%${s}%,local_text.ilike.%${s}%`);
      }
      return read(must(await q).map((p) => ({ ...p, label: p.verified ? tr("entry.table.colVerified") : p.source === "ai" ? tr("language.sources.aiUnverified") : tr("language.sources.manual") })));
    },
  }),

  defineTool({
    name: "search_memories",
    kind: "read",
    description: "Journal memories, as short excerpts. Filter by text, trip and date range.",
    input: z.object({ query: z.string().max(80).optional(), tripId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() }),
    handler: async (i, ctx) => {
      let q = ctx.db.from("memories").select("id, trip_id, date, title, body, mood, city_id, place_id").order("date", { ascending: false }).limit(30);
      if (i.tripId) q = q.eq("trip_id", i.tripId);
      if (i.from) q = q.gte("date", i.from);
      if (i.to) q = q.lte("date", i.to);
      if (i.query) {
        const s = i.query.replace(/[%_,()]/g, "");
        q = q.or(`title.ilike.%${s}%,body.ilike.%${s}%`);
      }
      return read(must(await q).map((m) => ({ id: m.id, tripId: m.trip_id, date: m.date, title: m.title, excerpt: (m.body ?? "").slice(0, 280), mood: m.mood, cityId: m.city_id, placeId: m.place_id })));
    },
  }),

  defineTool({
    name: "get_weather",
    kind: "read",
    description: "Weather for a city: the daily forecast when the dates are within the next ~2 weeks, otherwise typical (climate) values for the months involved. Say which one you used.",
    input: z.object({ cityId: uuid, from: isoDate.optional(), to: isoDate.optional() }),
    handler: async (i, ctx) => {
      const c = await cityById(ctx, i.cityId);
      if (c.lat == null || c.lng == null) return read({ city: c.name, error: "This city has no coordinates." });
      const from = i.from ?? ctx.today;
      const to = i.to ?? from;
      const horizon = new Date(Date.parse(ctx.today) + 14 * 864e5).toISOString().slice(0, 10);
      if (from <= horizon) {
        const f = await ctx.services.getForecast(c.lat, c.lng);
        if (f) return read({ city: c.name, source: "forecast", days: f.filter((d) => d.date >= from && d.date <= to) });
      }
      const climate = await ctx.services.getClimate(c.lat, c.lng);
      const months = new Set([Number(from.slice(5, 7)), Number(to.slice(5, 7))]);
      return read({ city: c.name, source: "typical", note: "Climate averages, not a forecast.", months: (climate ?? []).filter((m) => months.has(m.month)) });
    },
  }),

  defineTool({
    name: "get_exchange_rate",
    kind: "read",
    description: "Current exchange rate: how many units of `to` one unit of `from` buys.",
    input: z.object({ from: z.string().regex(/^[A-Z]{3}$/), to: z.string().regex(/^[A-Z]{3}$/) }),
    handler: async (i, ctx) => {
      const rates = await ctx.services.getRates(i.to);
      const inTo = rateToBase(rates, i.from);
      if (!inTo) return read({ error: "Rate unavailable." });
      return read({ from: i.from, to: i.to, rate: inTo, updatedAt: rates?.updatedAt ?? null, stale: rates?.stale ?? false });
    },
  }),

  defineTool({
    name: "get_travel_time",
    kind: "read",
    description: "Estimated travel time between two saved places or coordinates, by mode (walk, transit, drive). Atlas has no routing service: this is a straight-line estimate with a detour factor; always call it an estimate.",
    input: z.object({
      fromPlaceId: uuid.optional(),
      toPlaceId: uuid.optional(),
      from: z.object({ lat: z.number(), lng: z.number() }).optional(),
      to: z.object({ lat: z.number(), lng: z.number() }).optional(),
      mode: z.enum(["walk", "transit", "drive"]).default("walk"),
    }),
    handler: async (i, ctx) => {
      const point = async (id: string | undefined, p: { lat: number; lng: number } | undefined) => {
        if (p) return p;
        if (!id) return null;
        const r = must(await ctx.db.from("places").select("lat, lng").eq("id", id).maybeSingle()) as { lat: number | null; lng: number | null } | null;
        return r && r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null;
      };
      const [a, b] = await Promise.all([point(i.fromPlaceId, i.from), point(i.toPlaceId, i.to)]);
      if (!a || !b) return read({ error: "One of the points has no coordinates." });
      const km = distanceKm(a, b) * 1.3;
      const speed = { walk: 4.5, transit: 18, drive: 25 }[i.mode];
      const overhead = { walk: 0, transit: 8, drive: 5 }[i.mode];
      return read({ estimate: true, mode: i.mode, distanceKm: Math.round(km * 10) / 10, minutes: Math.round((km / speed) * 60 + overhead) });
    },
  }),

  defineTool({
    name: "get_stats",
    kind: "read",
    description: "Travel stats for a year or all time: countries, new countries, cities, days on the road, distance, places visited, money.",
    input: z.object({ year: z.number().int().min(1950).max(2100).optional() }),
    handler: async (i, ctx) => {
      const [rows, countries, cities, places, expenses] = await Promise.all([
        ctx.db.from("trips").select("id, title, status, start_date, end_date, total_budget, is_sample").then(must),
        ctx.db.from("trip_countries").select(TC_COLS).then(must),
        ctx.db.from("cities").select(CITY_COLS).then(must),
        ctx.db.from("places").select("id, name, city_id, category").then(must),
        ctx.db.from("expenses").select("id, trip_id, date, kind, category, amount_base").then(must),
      ]);
      // The same definitions as Travel Stats: sample trips never count, dream trips stay apart in the model.
      const trips = withEffectiveStatus(rows, ctx.today).filter((t) => !t.is_sample);
      const tripIds = new Set(trips.map((t) => t.id));
      const stays = countries.filter((c) => tripIds.has(c.trip_id));
      const stayOf = new Map(stays.map((c) => [c.id, c]));
      const cityRows = cities.filter((c) => stayOf.has(c.trip_country_id));
      const cityOf = new Map(cityRows.map((c) => [c.id, c]));
      const st = ctx.settings;
      const home = st?.home_lat != null && st?.home_lng != null ? { name: st.home_city ?? tr("nav.home"), lat: st.home_lat, lng: st.home_lng } : DEFAULT_HOME;
      // Straight lines home → cities → home; the stats page refines these with real routes.
      const legs: StatsLeg[] = trips.flatMap((t) => {
        const stops = cityRows
          .filter((c) => stayOf.get(c.trip_country_id)!.trip_id === t.id && c.lat != null && c.lng != null)
          .sort((a, b) => (a.arrive_date ?? "").localeCompare(b.arrive_date ?? "") || stayOf.get(a.trip_country_id)!.order_index - stayOf.get(b.trip_country_id)!.order_index || a.order_index - b.order_index);
        if (!stops.length) return [];
        const pts = [{ ...home, date: t.start_date }, ...stops.map((c) => ({ lat: c.lat!, lng: c.lng!, date: c.arrive_date })), { ...home, date: t.end_date }];
        return pts.slice(1).map((p, k) => ({ tripId: t.id, date: p.date, mode: null, km: distanceKm(pts[k]!, p), fromOffset: null, toOffset: null }));
      });
      const input: StatsInput = {
        today: ctx.today,
        currency: st?.base_currency ?? "USD",
        home,
        trips: trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start: t.start_date, end: t.end_date, travellers: null, budget: t.total_budget })),
        stays: stays.map((c) => ({ id: c.id, tripId: c.trip_id, code: c.country_code.trim(), arrive: c.arrive_date, depart: c.depart_date })),
        cities: cityRows.map((c) => {
          const s = stayOf.get(c.trip_country_id)!;
          return { id: c.id, tripId: s.trip_id, stayId: s.id, name: c.name, code: s.country_code.trim(), lat: c.lat, lng: c.lng, arrive: c.arrive_date, depart: c.depart_date, elevation: null };
        }),
        places: places.filter((p) => cityOf.has(p.city_id)).map((p) => {
          const c = cityOf.get(p.city_id)!;
          const s = stayOf.get(c.trip_country_id)!;
          return { id: p.id, tripId: s.trip_id, cityId: c.id, name: p.name, code: s.country_code.trim(), category: p.category ?? undefined };
        }),
        expenses: expenses.filter((e) => tripIds.has(e.trip_id)).map((e) => ({ id: e.id, tripId: e.trip_id, code: null, category: e.category, kind: e.kind, amount: Number(e.amount_base), date: e.date })),
        legs,
      };
      const v = computeStats(buildModel(input), i.year ?? "all");
      return read({
        period: i.year ?? "all time",
        countriesVisited: v.countries.visited + v.countries.territories,
        countriesPlanned: v.countries.planned + v.countries.plannedTerritories,
        visitedCountries: v.countries.visitedCodes.map((c) => countryName(c)),
        citiesVisited: v.cities.visited,
        citiesPlanned: v.cities.planned,
        daysOnRoad: v.days.completed,
        daysPlanned: v.days.planned,
        distanceKmApprox: Math.round(v.distance.completed.km),
        placesVisited: v.places.visited,
        tripsCompleted: v.trips.completed,
        tripsPlanned: v.trips.planned,
        money: { total: v.spending.total, perDay: v.spending.perDay },
        currency: input.currency,
      });
    },
  }),
];

function sum<T extends { amount_base: number | string }>(rows: T[], f: (r: T) => boolean) {
  return round(rows.filter(f).reduce((s, r) => s + Number(r.amount_base), 0));
}
function round(n: number) {
  return Math.round(n * 100) / 100;
}
