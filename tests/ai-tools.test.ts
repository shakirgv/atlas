import { describe, expect, it } from "vitest";
import { TOOLS, apiTools, runTool } from "@/lib/ai/tools/registry";
import { FORBIDDEN_KEYS, keysDeep, scrub } from "@/lib/ai/sanitize";
import type { ToolCtx } from "@/lib/ai/tools/types";
import { fakeDb, fixtures, IDS } from "./helpers/fake-db";

function ctx(tables = fixtures()) {
  const { db, touched } = fakeDb(tables);
  const c: ToolCtx = {
    db,
    settings: { base_currency: "USD", home_timezone: "Asia/Baku", home_city: "Baku" } as ToolCtx["settings"],
    page: { route: "/itinerary", tripId: IDS.trip, dayId: IDS.day2 },
    client: { timeZone: "Asia/Baku", now: "2027-01-09T10:00:00Z" },
    services: {
      getForecast: async () => [{ date: "2027-01-10", code: 71, tmax: -5, tmin: -12, rainChance: 40 }],
      getClimate: async () => [{ month: 1, tmax: -4, tmin: -10, precip: 50, wetDays: 18 }],
      getRates: async (base) => ({ base, rates: { USD: 1, RUB: 90, EUR: 0.9 }, updatedAt: null, stale: false }),
    },
    today: "2027-01-09",
  };
  return { c, touched };
}

/** One valid input per read tool, so every tool is exercised. */
const READ_INPUTS: Record<string, unknown> = {
  get_current_context: {},
  list_trips: {},
  get_trip_overview: { tripId: IDS.trip },
  get_itinerary: { tripId: IDS.trip },
  search_places: { tripId: IDS.trip },
  get_bookings: { tripId: IDS.trip },
  get_budget: { tripId: IDS.trip },
  get_expenses: { tripId: IDS.trip },
  get_packing: { tripId: IDS.trip },
  search_memories: { query: "snow" },
  get_weather: { cityId: IDS.city, from: "2027-01-10", to: "2027-01-11" },
  get_exchange_rate: { from: "RUB", to: "USD" },
  get_travel_time: { fromPlaceId: IDS.place, to: { lat: 55.76, lng: 37.62 }, mode: "walk" },
  get_stats: {},
  get_phrases: { language: "ru" },
};

describe("tool registry", () => {
  it("has a valid API definition for every tool, and web search only when enabled", () => {
    const defs = apiTools({ webSearch: false });
    expect(defs).toHaveLength(TOOLS.length);
    for (const d of defs) expect((d as { input_schema: { type: string } }).input_schema.type).toBe("object");
    expect(apiTools({ webSearch: true }).some((t) => (t as { name: string }).name === "web_search")).toBe(true);
  });

  it("covers every read tool in the fixtures below", () => {
    expect(TOOLS.filter((t) => t.kind === "read").map((t) => t.name).sort()).toEqual(Object.keys(READ_INPUTS).sort());
  });

  it("rejects invalid input instead of running the handler", async () => {
    const r = await runTool("get_itinerary", { tripId: "not-a-uuid" }, ctx().c);
    expect(r.ok).toBe(false);
  });
});

describe("read tool handlers", () => {
  it("get_itinerary returns days with stops, times and linked places", async () => {
    const r = await runTool("get_itinerary", { tripId: IDS.trip }, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error(JSON.stringify(r));
    const data = r.result.data as { days: { id: string; city: string; stops: { title: string; start: string; place: { name: string } }[] }[] };
    expect(data.days).toHaveLength(2);
    expect(data.days[1]!.city).toBe("Moscow");
    expect(data.days[1]!.stops[0]).toMatchObject({ title: "Red Square", start: "18:30", place: { name: "Red Square" } });
  });

  it("list_trips leaves dream trips out by default", async () => {
    const t = fixtures();
    t.trips!.push({ id: "dream", title: "Patagonia someday", status: "dreaming", start_date: null, end_date: null, total_budget: null });
    const r = await runTool("list_trips", {}, ctx(t).c);
    if (!r.ok || r.result.kind !== "read") throw new Error();
    expect((r.result.data as { title: string }[]).map((x) => x.title)).toEqual(["Russia winter"]);
  });

  it("get_budget summarizes committed and planned money", async () => {
    const r = await runTool("get_budget", { tripId: IDS.trip }, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error(JSON.stringify(r));
    expect(r.result.data).toMatchObject({ total: 3000, planned: 120, spent: 0, committed: 120, unallocated: 2880 });
  });

  it("get_weather uses the forecast near today and labels its source", async () => {
    const r = await runTool("get_weather", READ_INPUTS.get_weather, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error();
    expect(r.result.data).toMatchObject({ city: "Moscow", source: "forecast" });
  });

  it("get_travel_time is marked as an estimate", async () => {
    const r = await runTool("get_travel_time", READ_INPUTS.get_travel_time, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error(JSON.stringify(r));
    expect(r.result.data).toMatchObject({ estimate: true, mode: "walk" });
  });

  it("get_phrases labels AI phrases as not verified", async () => {
    const r = await runTool("get_phrases", { language: "ru", category: "Emergency" }, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error(JSON.stringify(r));
    expect(r.result.data).toEqual([expect.objectContaining({ english: "Help!", label: "AI · not verified" })]);
    const all = await runTool("get_phrases", {}, ctx().c);
    if (!all.ok || all.result.kind !== "read") throw new Error(JSON.stringify(all));
    expect(all.result.data).toEqual([{ code: "ru", name: "Russian", countries: ["RU"], phrases: 2 }]);
  });

  it("search_memories returns excerpts, not full bodies", async () => {
    const r = await runTool("search_memories", { query: "snow" }, ctx().c);
    if (!r.ok || r.result.kind !== "read") throw new Error();
    const [m] = r.result.data as { excerpt: string; body?: string }[];
    expect(m!.excerpt.length).toBeLessThanOrEqual(280);
    expect(m).not.toHaveProperty("body");
  });
});

describe("sensitive data is never exposed", () => {
  it("no read tool output contains document, PIN, loyalty, token or contact fields, and none reads documents", async () => {
    for (const [name, input] of Object.entries(READ_INPUTS)) {
      const { c, touched } = ctx();
      const r = await runTool(name, input, c);
      expect(r.ok, `${name}: ${JSON.stringify(r)}`).toBe(true);
      if (!r.ok || r.result.kind !== "read") continue;
      const keys = keysDeep(r.result.data);
      for (const k of FORBIDDEN_KEYS) expect(keys.has(k), `${name} returned ${k}`).toBe(false);
      expect(JSON.stringify(r.result.data)).not.toMatch(/P1234567|docs\/p\.pdf|ABC123/);
      expect(touched.has("documents"), `${name} read documents`).toBe(false);
    }
  });

  it("scrub removes forbidden keys at any depth", () => {
    expect(scrub({ a: 1, document_id: "x", nested: [{ reference_no: "y", ok: true }] })).toEqual({ a: 1, nested: [{ ok: true }] });
  });
});

describe("write tools only propose", () => {
  it("propose_itinerary_changes builds a card for Day 2 with an overlap warning", async () => {
    const r = await runTool("propose_itinerary_changes", { tripId: IDS.trip, changes: [{ action: "add", dayId: IDS.day2, title: "Bolshoi Theatre", type: "activity", start: "19:00", end: "22:00" }] }, ctx().c);
    if (!r.ok || r.result.kind !== "proposal") throw new Error(JSON.stringify(r));
    const d = r.result.draft;
    expect(d.title).toBe("Add 1 stop to Day 2 · Moscow");
    expect(d.payload.rows[0]!.ops).toEqual([{ fn: "addStop", dayId: IDS.day2, stop: expect.objectContaining({ title: "Bolshoi Theatre", start_time: "19:00" }) }]);
    expect(d.payload.warnings.join(" ")).toMatch(/overlaps/);
    expect(d.payload.versionKeys.days).toContain(IDS.day2);
  });

  it("refuses a day from another trip", async () => {
    const t = fixtures();
    t.itinerary_days!.push({ id: "44444444-4444-4444-8444-444444444449", trip_country_id: "other", day_number: 1, date: null, city_id: null });
    const r = await runTool("propose_itinerary_changes", { tripId: IDS.trip, changes: [{ action: "add", dayId: "44444444-4444-4444-8444-444444444449", title: "X" }] }, ctx(t).c);
    expect(r.ok).toBe(false);
  });

  it("propose_add_expenses converts with the current rate", async () => {
    const r = await runTool("propose_add_expenses", { tripId: IDS.trip, expenses: [{ date: "2027-01-12", title: "Metro", category: "transport", amount: 900, currency: "RUB" }] }, ctx().c);
    if (!r.ok || r.result.kind !== "proposal") throw new Error(JSON.stringify(r));
    const op = r.result.draft.payload.rows[0]!.ops[0]!;
    expect(op.fn).toBe("createExpense");
    if (op.fn === "createExpense") expect(op.expense.fx_rate).toBeCloseTo(1 / 90, 6);
  });

  it("propose_packing_items skips items already on the list", async () => {
    const r = await runTool("propose_packing_items", { tripId: IDS.trip, items: [{ label: "Gloves", category: "Clothes" }, { label: "Thermal socks", category: "Clothes", quantity: 3 }] }, ctx().c);
    if (!r.ok || r.result.kind !== "proposal") throw new Error(JSON.stringify(r));
    expect(r.result.draft.payload.rows.map((x) => x.label)).toEqual(["Thermal socks ×3"]);
  });

  it("propose_phrases builds a confirm card, warns about verification and skips duplicates", async () => {
    const r = await runTool(
      "propose_phrases",
      { language: "ru", phrases: [{ english: "Thank you", local: "Спасибо" }, { english: "Where is the metro?", local: "Где метро?", transliteration: "gde metro", category: "Directions" }] },
      ctx().c,
    );
    if (!r.ok || r.result.kind !== "proposal") throw new Error(JSON.stringify(r));
    const d = r.result.draft;
    expect(d.kind).toBe("add_phrases");
    expect(d.title).toBe("Add 2 Russian phrases");
    expect(d.payload.warnings.join(" ")).toMatch(/not verified/);
    expect(d.payload.warnings.join(" ")).toMatch(/Thank you.*already/);
    expect(d.payload.rows[1]!.ops).toEqual([{ fn: "addPhrases", language: "ru", phrases: [{ english: "Where is the metro?", local_text: "Где метро?", transliteration: "gde metro", category: "Directions", notes: null }] }]);
    expect(d.payload.versionKeys.phrasesLanguage).toBe("ru");
  });
});
