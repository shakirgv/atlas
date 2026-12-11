import { tr } from "@/lib/i18n";
import { z } from "zod";
import { BOOKING_TYPES, EXPENSE_CATEGORIES, PLACE_CATEGORIES, STOP_TYPES } from "@/lib/types";
import { PHRASE_CATEGORIES, languageMeta } from "@/lib/language/catalog";
import { normalizeName } from "@/lib/normalize-name";
import { rateToBase } from "@/lib/money";
import type { DiffRow, ExecOp, ProposalDraft, ProposalPayload, StopFields } from "@/lib/ai/proposals/types";
import { findOverlaps } from "@/lib/ai/proposals/checks";
import { defineTool, type ToolCtx, type WriteResult } from "./types";

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T;
}

function proposal(kind: ProposalDraft["kind"], title: string, payload: Partial<ProposalPayload>): WriteResult {
  return { kind: "proposal", draft: { kind, title, payload: { rows: [], warnings: [], versionKeys: {}, edit: null, ...payload } } };
}

const timeRange = (s?: string | null, e?: string | null) => (s ? `${s}${e ? `–${e}` : ""}` : "no time");

// ---------------------------------------------------------------------------
// Itinerary
// ---------------------------------------------------------------------------
const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), dayId: uuid, title: z.string().min(1).max(200), type: z.enum(STOP_TYPES).default("activity"), start: hhmm.optional(), end: hhmm.optional(), placeId: uuid.optional(), notes: z.string().max(2000).optional() }),
  z.object({ action: z.literal("update"), stopId: uuid, title: z.string().min(1).max(200).optional(), type: z.enum(STOP_TYPES).optional(), start: hhmm.nullish(), end: hhmm.nullish(), placeId: uuid.nullish(), notes: z.string().max(2000).nullish() }),
  z.object({ action: z.literal("move"), stopId: uuid, toDayId: uuid, start: hhmm.optional(), end: hhmm.optional() }),
  z.object({ action: z.literal("remove"), stopId: uuid }),
]);

async function itineraryProposal(i: { tripId: string; changes: z.output<typeof changeSchema>[] }, ctx: ToolCtx): Promise<WriteResult> {
  const tcs = must(await ctx.db.from("trip_countries").select("id").eq("trip_id", i.tripId));
  const tcIds = new Set(tcs.map((t) => t.id));
  const stopIds = i.changes.filter((c) => c.action !== "add").map((c) => (c as { stopId: string }).stopId);
  const stops = stopIds.length ? must(await ctx.db.from("itinerary_items").select("id, day_id, title, type, start_time, end_time, place_id, notes, order_index").in("id", stopIds)) : [];
  const stopMap = new Map(stops.map((s) => [s.id, s]));
  for (const id of stopIds) if (!stopMap.has(id)) throw new Error(`Stop ${id} not found. Read the itinerary again.`);
  const dayIds = [...new Set([...i.changes.flatMap((c) => (c.action === "add" ? [c.dayId] : c.action === "move" ? [c.toDayId] : [])), ...stops.map((s) => s.day_id)])];
  const days = must(await ctx.db.from("itinerary_days").select("id, trip_country_id, day_number, date, city_id").in("id", dayIds));
  const dayMap = new Map(days.map((d) => [d.id, d]));
  for (const id of dayIds) {
    const d = dayMap.get(id);
    if (!d) throw new Error(`Day ${id} not found. Read the itinerary again.`);
    if (!tcIds.has(d.trip_country_id)) throw new Error("That day belongs to another trip.");
  }
  const cityIds = [...new Set(days.map((d) => d.city_id).filter(Boolean))] as string[];
  const cities = cityIds.length ? must(await ctx.db.from("cities").select("id, name").in("id", cityIds)) : [];
  const cityName = new Map(cities.map((c) => [c.id, c.name]));
  const dayLabel = (id: string) => {
    const d = dayMap.get(id)!;
    const city = d.city_id ? cityName.get(d.city_id) : null;
    return `Day ${d.day_number}${city ? ` · ${city}` : ""}`;
  };
  const placeIds = i.changes.flatMap((c) => ("placeId" in c && c.placeId ? [c.placeId] : []));
  const places = placeIds.length ? must(await ctx.db.from("places").select("id, name, opening_hours").in("id", placeIds)) : [];
  const placeMap = new Map(places.map((p) => [p.id, p]));

  const existing = must(await ctx.db.from("itinerary_items").select("id, day_id, title, start_time, end_time").in("day_id", dayIds));
  // Simulate the day plans after the change, for overlap warnings.
  const after = new Map(existing.map((s) => [s.id, { ...s, start_time: s.start_time?.slice(0, 5) ?? null, end_time: s.end_time?.slice(0, 5) ?? null }]));
  const rows: (DiffRow & { ops: ExecOp[] })[] = [];
  const warnings: string[] = [];
  const hrefFor = (dayId: string) => `/itinerary?country=${dayMap.get(dayId)!.trip_country_id}&day=${dayId}`;

  i.changes.forEach((c, n) => {
    if (c.action === "add") {
      const stop: StopFields = { title: c.title, type: c.type, start_time: c.start ?? null, end_time: c.end ?? null, place_id: c.placeId ?? null, notes: c.notes ?? null };
      after.set(`new-${n}`, { id: `new-${n}`, day_id: c.dayId, title: c.title, start_time: stop.start_time ?? null, end_time: stop.end_time ?? null });
      rows.push({ change: "add", label: `${dayLabel(c.dayId)}: ${c.title}`, after: timeRange(c.start, c.end), href: hrefFor(c.dayId), ops: [{ fn: "addStop", dayId: c.dayId, stop }] });
      const p = c.placeId ? placeMap.get(c.placeId) : null;
      if (p?.opening_hours) warnings.push(`${p.name}: check opening hours (${p.opening_hours}).`);
    } else if (c.action === "update") {
      const s = stopMap.get(c.stopId)!;
      const patch: Partial<StopFields> = {};
      if (c.title !== undefined) patch.title = c.title;
      if (c.type !== undefined) patch.type = c.type;
      if (c.start !== undefined) patch.start_time = c.start;
      if (c.end !== undefined) patch.end_time = c.end;
      if (c.placeId !== undefined) patch.place_id = c.placeId;
      if (c.notes !== undefined) patch.notes = c.notes;
      const cur = after.get(s.id);
      if (cur) after.set(s.id, { ...cur, title: patch.title ?? cur.title, start_time: patch.start_time !== undefined ? patch.start_time : cur.start_time, end_time: patch.end_time !== undefined ? patch.end_time : cur.end_time });
      rows.push({
        change: "update",
        label: `${dayLabel(s.day_id)}: ${s.title}`,
        before: `${s.title} · ${timeRange(s.start_time?.slice(0, 5), s.end_time?.slice(0, 5))}`,
        after: `${patch.title ?? s.title} · ${timeRange(patch.start_time !== undefined ? patch.start_time : s.start_time?.slice(0, 5), patch.end_time !== undefined ? patch.end_time : s.end_time?.slice(0, 5))}`,
        href: hrefFor(s.day_id),
        ops: [{ fn: "updateStop", id: s.id, patch }],
      });
    } else if (c.action === "move") {
      const s = stopMap.get(c.stopId)!;
      const ops: ExecOp[] = [{ fn: "moveStop", id: s.id, dayId: c.toDayId }];
      const patch: Partial<StopFields> = {};
      if (c.start) patch.start_time = c.start;
      if (c.end) patch.end_time = c.end;
      if (Object.keys(patch).length) ops.push({ fn: "updateStop", id: s.id, patch });
      const cur = after.get(s.id)!;
      after.set(s.id, { ...cur, day_id: c.toDayId, start_time: patch.start_time ?? cur.start_time, end_time: patch.end_time ?? cur.end_time });
      rows.push({ change: "move", label: s.title, before: dayLabel(s.day_id), after: `${dayLabel(c.toDayId)}${c.start ? ` at ${c.start}` : ""}`, href: hrefFor(c.toDayId), ops });
    } else {
      const s = stopMap.get(c.stopId)!;
      after.delete(s.id);
      rows.push({ change: "remove", label: `${dayLabel(s.day_id)}: ${s.title}`, before: timeRange(s.start_time?.slice(0, 5), s.end_time?.slice(0, 5)), href: hrefFor(s.day_id), ops: [{ fn: "deleteStop", id: s.id }] });
    }
  });

  for (const dayId of dayIds) {
    for (const [a, b] of findOverlaps([...after.values()].filter((s) => s.day_id === dayId))) warnings.push(`${dayLabel(dayId)}: “${a}” overlaps “${b}”.`);
  }

  const adds = i.changes.filter((c) => c.action === "add");
  const oneDay = new Set(i.changes.map((c) => (c.action === "add" ? c.dayId : c.action === "move" ? c.toDayId : stopMap.get(c.stopId)!.day_id)));
  const title =
    adds.length === i.changes.length && oneDay.size === 1
      ? `Add ${adds.length} stop${adds.length === 1 ? "" : "s"} to ${dayLabel([...oneDay][0]!)}`
      : `Change the itinerary (${i.changes.length} change${i.changes.length === 1 ? "" : "s"})`;
  const firstDay = dayMap.get([...oneDay][0]!)!;
  return proposal("itinerary_changes", title, { rows, warnings, versionKeys: { days: dayIds }, edit: { kind: "itinerary", tripCountryId: firstDay.trip_country_id, dayId: oneDay.size === 1 ? firstDay.id : null } });
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
export const writeTools = [
  defineTool({
    name: "propose_itinerary_changes",
    kind: "write",
    description:
      "Propose changes to itinerary days: add, update (time, title, type, place, notes), move to another day, or remove stops. Nothing is saved: the user sees a card and confirms. Use day and stop ids from get_itinerary.",
    input: z.object({ tripId: uuid, changes: z.array(changeSchema).min(1).max(30) }),
    handler: itineraryProposal,
  }),

  defineTool({
    name: "propose_add_places",
    kind: "write",
    description: "Propose new saved places in a city (status 'want'). Include coordinates only if you know them reliably. Nothing is saved until the user confirms.",
    input: z.object({
      places: z
        .array(
          z.object({
            cityId: uuid,
            name: z.string().min(1).max(160),
            category: z.enum(PLACE_CATEGORIES),
            lat: z.number().min(-90).max(90).optional(),
            lng: z.number().min(-180).max(180).optional(),
            address: z.string().max(300).optional(),
            notes: z.string().max(2000).optional(),
            mustSee: z.boolean().optional(),
            openingHours: z.string().max(300).optional(),
            url: z.url().optional(),
          }),
        )
        .min(1)
        .max(30),
    }),
    handler: async (i, ctx) => {
      const cityIds = [...new Set(i.places.map((p) => p.cityId))];
      const cities = must(await ctx.db.from("cities").select("id, name").in("id", cityIds));
      const cityName = new Map(cities.map((c) => [c.id, c.name]));
      for (const id of cityIds) if (!cityName.has(id)) throw new Error(`City ${id} not found.`);
      const existing = must(await ctx.db.from("places").select("name, city_id").in("city_id", cityIds));
      const have = new Set(existing.map((p) => `${p.city_id}|${normalizeName(p.name)}`));
      const warnings: string[] = [];
      const rows = i.places.map((p) => {
        if (have.has(`${p.cityId}|${normalizeName(p.name)}`)) warnings.push(`${p.name} is already saved in ${cityName.get(p.cityId)}.`);
        const notes = [p.mustSee ? "Must-see." : null, p.notes ?? null].filter(Boolean).join(" ") || null;
        return {
          change: "add" as const,
          label: `${p.name} · ${cityName.get(p.cityId)}`,
          after: [p.category, p.mustSee ? "must-see" : null, p.lat != null ? "with location" : "no location"].filter(Boolean).join(" · "),
          href: `/cities/${p.cityId}`,
          ops: [{ fn: "createPlace" as const, place: { name: p.name, city_id: p.cityId, category: p.category, status: "want", lat: p.lat ?? null, lng: p.lng ?? null, address: p.address ?? null, notes, opening_hours: p.openingHours ?? null, url: p.url ?? null } }],
        };
      });
      const city = cityIds.length === 1 ? ` in ${cityName.get(cityIds[0]!)}` : "";
      return proposal("add_places", `Add ${rows.length} place${rows.length === 1 ? "" : "s"}${city}`, { rows, warnings, versionKeys: { cities: cityIds }, edit: cityIds.length === 1 ? { kind: "places", cityId: cityIds[0]! } : null });
    },
  }),

  defineTool({
    name: "propose_add_expenses",
    kind: "write",
    description: "Propose new expenses or estimates (kind 'planned' for estimates, 'actual' for money spent). Amounts in their own currency; Atlas converts to the base currency. Nothing is saved until the user confirms.",
    input: z.object({
      tripId: uuid,
      expenses: z
        .array(
          z.object({
            date: isoDate,
            title: z.string().max(160),
            category: z.enum(EXPENSE_CATEGORIES),
            kind: z.enum(["planned", "actual"]).default("planned"),
            amount: z.number().positive(),
            currency: z.string().regex(/^[A-Z]{3}$/),
            tripCountryId: uuid.optional(),
            cityId: uuid.optional(),
            notes: z.string().max(2000).optional(),
          }),
        )
        .min(1)
        .max(30),
    }),
    handler: async (i, ctx) => {
      const base = ctx.settings?.base_currency ?? "USD";
      const needsRates = i.expenses.some((e) => e.currency !== base);
      const rates = needsRates ? await ctx.services.getRates(base) : null;
      const rows = i.expenses.map((e) => {
        const fx = e.currency === base ? 1 : rateToBase(rates, e.currency);
        if (!fx) throw new Error(`No exchange rate for ${e.currency}. Ask the user for a rate.`);
        return {
          change: "add" as const,
          label: e.title || e.category,
          after: `${e.amount} ${e.currency} · ${e.kind === "planned" ? "estimate" : "spent"} · ${e.date}`,
          href: `/budget`,
          ops: [{ fn: "createExpense" as const, expense: { trip_id: i.tripId, trip_country_id: e.tripCountryId ?? null, city_id: e.cityId ?? null, date: e.date, title: e.title, category: e.category, kind: e.kind, amount: e.amount, currency: e.currency, fx_rate: fx, notes: e.notes ?? null } }],
        };
      });
      const all = i.expenses.every((e) => e.kind === "planned") ? "estimate" : "expense";
      const first = i.expenses[0]!;
      return proposal("add_expenses", `Add ${rows.length} ${all}${rows.length === 1 ? "" : "s"}`, {
        rows,
        edit: { kind: "expense", tripCountryId: first.tripCountryId ?? null, preset: { kind: first.kind, category: first.category, cityId: first.cityId ?? null, amount: first.amount, currency: first.currency, title: first.title, date: first.date } },
      });
    },
  }),

  defineTool({
    name: "propose_update_estimates",
    kind: "write",
    description: "Propose new amounts for existing expenses or estimates (ids from get_expenses). Amounts in each expense's own currency.",
    input: z.object({ updates: z.array(z.object({ expenseId: uuid, amount: z.number().positive() })).min(1).max(30) }),
    handler: async (i, ctx) => {
      const ids = i.updates.map((u) => u.expenseId);
      const rows0 = must(await ctx.db.from("expenses").select("id, title, category, amount, currency, kind").in("id", ids));
      const map = new Map(rows0.map((r) => [r.id, r]));
      const rows = i.updates.map((u) => {
        const r = map.get(u.expenseId);
        if (!r) throw new Error(`Expense ${u.expenseId} not found.`);
        return { change: "update" as const, label: r.title || r.category, before: `${r.amount} ${r.currency}`, after: `${u.amount} ${r.currency}`, href: "/budget", ops: [{ fn: "updateExpenseAmount" as const, id: r.id, amount: u.amount }] };
      });
      return proposal("update_estimates", `Update ${rows.length} amount${rows.length === 1 ? "" : "s"}`, { rows, versionKeys: { expenses: ids } });
    },
  }),

  defineTool({
    name: "propose_packing_items",
    kind: "write",
    description: "Propose packing-list items for a trip. A quantity can be written at the end of the label (e.g. 'Socks ×5'): Atlas stores it as the item's quantity. Apps and other things to set up before leaving go in the category 'Before you go'.",
    input: z.object({ tripId: uuid, items: z.array(z.object({ label: z.string().min(1).max(100), category: z.string().min(1).max(40), quantity: z.number().int().min(1).max(99).optional(), bag: z.string().max(30).optional() })).min(1).max(80) }),
    handler: async (i, ctx) => {
      const existing = must(await ctx.db.from("packing_items").select("label").eq("trip_id", i.tripId));
      const have = new Set(existing.map((e) => e.label.toLowerCase()));
      const warnings: string[] = [];
      const rows = i.items.flatMap((it) => {
        const label = `${it.label}${it.quantity && it.quantity > 1 ? ` ×${it.quantity}` : ""}${it.bag ? ` (${it.bag})` : ""}`.slice(0, 120);
        if (have.has(label.toLowerCase())) {
          warnings.push(`“${label}” is already on the list.`);
          return [];
        }
        return [{ change: "add" as const, label, after: it.category, href: "/packing", ops: [{ fn: "addPacking" as const, tripId: i.tripId, items: [{ label, category: it.category }] }] }];
      });
      if (!rows.length) throw new Error("Every item is already on the packing list.");
      return proposal("packing_items", `Add ${rows.length} packing item${rows.length === 1 ? "" : "s"}`, { rows, warnings, versionKeys: { packingTrip: i.tripId }, edit: { kind: "packing" } });
    },
  }),

  defineTool({
    name: "propose_booking_draft",
    kind: "write",
    description: "Prepare a booking for the user to finish and save in the booking form. It is never saved directly. Never invent confirmation numbers or prices.",
    input: z.object({
      tripId: uuid,
      type: z.enum(BOOKING_TYPES),
      title: z.string().min(1).max(160),
      start: z.string().max(25).optional(),
      end: z.string().max(25).optional(),
      from: z.string().max(160).optional(),
      to: z.string().max(160).optional(),
      cost: z.number().nonnegative().optional(),
      currency: z.string().regex(/^[A-Z]{3}$/).optional(),
      tripCountryId: uuid.optional(),
      cityId: uuid.optional(),
    }),
    handler: async (i) => {
      const draft = { trip_id: i.tripId, type: i.type, title: i.title, start_at: i.start ?? "", end_at: i.end ?? "", from_label: i.from ?? "", to_label: i.to ?? "", cost: i.cost ?? "", currency: i.currency ?? "", trip_country_id: i.tripCountryId ?? "", city_id: i.cityId ?? "" };
      const rows: (DiffRow & { ops: ExecOp[] })[] = [{ change: "add", label: i.title, after: [i.type, i.start, i.from && i.to ? `${i.from} → ${i.to}` : null, i.cost != null ? `${i.cost} ${i.currency ?? ""}` : null].filter(Boolean).join(" · "), ops: [] }];
      return proposal("booking_draft", `Booking draft: ${i.title}`, { rows, edit: { kind: "booking", draft } });
    },
  }),

  defineTool({
    name: "propose_memory_draft",
    kind: "write",
    description: "Draft a journal memory for a day. The user edits and saves it in the memory composer. Write in the user's language, first person, from what actually happened (itinerary, places) — never invent events.",
    input: z.object({ tripId: uuid, date: isoDate, title: z.string().max(160).optional(), body: z.string().min(1).max(8000), tripCountryId: uuid.optional(), cityId: uuid.optional() }),
    handler: async (i) =>
      proposal("memory_draft", `Memory draft · ${i.date}`, {
        rows: [{ change: "add", label: i.title ?? tr("shell.search.untitledMemory"), after: i.body.slice(0, 160) + (i.body.length > 160 ? "…" : ""), ops: [] }],
        edit: { kind: "memory", draft: { tripId: i.tripId, tripCountryId: i.tripCountryId ?? null, cityId: i.cityId ?? null, date: i.date, title: i.title ?? null, body: i.body } },
      }),
  }),

  defineTool({
    name: "propose_trip_draft",
    kind: "write",
    description: "Draft a new trip skeleton (title, dates, countries, cities). The user finishes it in the trip form; countries and cities are added from the trip page.",
    input: z.object({ title: z.string().min(1).max(120), start: isoDate.optional(), end: isoDate.optional(), dream: z.boolean().default(false), countries: z.array(z.string().max(60)).max(20).default([]), cities: z.array(z.string().max(80)).max(40).default([]), description: z.string().max(2000).optional() }),
    handler: async (i) =>
      proposal("trip_draft", `Trip draft: ${i.title}`, {
        rows: [
          { change: "add", label: i.title, after: [i.start && i.end ? `${i.start} → ${i.end}` : null, i.dream ? "dream trip" : null].filter(Boolean).join(" · ") || null, ops: [] },
          ...(i.countries.length ? [{ change: "add" as const, label: tr("common.countries"), after: i.countries.join(", "), ops: [] }] : []),
          ...(i.cities.length ? [{ change: "add" as const, label: tr("common.cities"), after: i.cities.join(", "), ops: [] }] : []),
        ],
        edit: { kind: "trip", draft: { title: i.title, description: i.description ?? null, start_date: i.start ?? null, end_date: i.end ?? null, status: i.dream ? "dreaming" : "planning", countries: i.countries, cities: i.cities } },
      }),
  }),
  defineTool({
    name: "propose_phrases",
    kind: "write",
    description:
      "Propose new phrases for the owner's shared phrasebook in one language (BCP-47 code like ru, kk, it). Give English, the local text in its native script, a simple transliteration (omit for Latin scripts), a category and a short usage/formality note. They are saved as 'AI · not verified' and only after the owner confirms. Check get_phrases first to avoid duplicates.",
    input: z.object({
      language: z.string().regex(/^[a-z]{2,3}$/),
      phrases: z
        .array(z.object({ english: z.string().min(1).max(300), local: z.string().min(1).max(300), transliteration: z.string().max(300).optional(), category: z.enum(PHRASE_CATEGORIES).default("Custom"), notes: z.string().max(400).optional() }))
        .min(1)
        .max(40),
    }),
    handler: async (i, ctx) => {
      const meta = languageMeta(i.language);
      if (!meta) throw new Error(`Unknown language code ${i.language}.`);
      const existing = must(await ctx.db.from("phrases").select("english, local_text").eq("language", i.language));
      const have = new Set(existing.map((p) => `${p.english.trim().toLowerCase()}|${p.local_text.trim()}`));
      const warnings = ["AI-written phrases are saved as “AI · not verified”. Check them with a native speaker or a trusted source."];
      const rows = i.phrases.map((p) => {
        if (have.has(`${p.english.trim().toLowerCase()}|${p.local.trim()}`)) warnings.push(`“${p.english}” is already in the phrasebook and will be skipped.`);
        return {
          change: "add" as const,
          label: `${p.english} → ${p.local}`,
          after: [p.transliteration, p.category, p.notes].filter(Boolean).join(" · ") || null,
          href: `/language/${i.language}`,
          ops: [{ fn: "addPhrases" as const, language: i.language, phrases: [{ english: p.english, local_text: p.local, transliteration: p.transliteration ?? null, category: p.category, notes: p.notes ?? null }] }],
        };
      });
      return proposal("add_phrases", `Add ${rows.length} ${meta.name} phrase${rows.length === 1 ? "" : "s"}`, { rows, warnings, versionKeys: { phrasesLanguage: i.language } });
    },
  }),
];
