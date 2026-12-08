/**
 * A tiny in-memory stand-in for the Supabase query builder: select (with column projection),
 * eq/neq/in/gte/lte/ilike filters, order, limit, single/maybeSingle. Enough for tool handlers.
 * `touched` records every table read, so tests can assert what a handler looked at.
 */
type Row = Record<string, unknown>;

export function fakeDb(tables: Record<string, Row[]>) {
  const touched = new Set<string>();
  const from = (table: string) => {
    touched.add(table);
    let cols: string[] | null = null;
    const filters: ((r: Row) => boolean)[] = [];
    let max: number | null = null;
    let mode: "many" | "single" | "maybe" = "many";
    const q = {
      select(c = "*") {
        cols = c.trim() === "*" ? null : c.split(",").map((s) => s.trim());
        return q;
      },
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      gte: (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) >= v), q),
      lte: (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) <= v), q),
      ilike: (k: string, v: string) => {
        const needle = v.replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[k] ?? "").toLowerCase().includes(needle));
        return q;
      },
      or: () => q,
      order: () => q,
      limit: (n: number) => ((max = n), q),
      single: () => ((mode = "single"), q),
      maybeSingle: () => ((mode = "maybe"), q),
      then(resolve: (v: { data: unknown; error: null | { message: string } }) => unknown) {
        let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        if (max != null) rows = rows.slice(0, max);
        const projected = rows.map((r) => (cols ? Object.fromEntries(cols.map((c) => [c, r[c] ?? null])) : { ...r }));
        if (mode === "many") return resolve({ data: projected, error: null });
        if (!projected.length) return resolve(mode === "single" ? { data: null, error: { message: "not found" } } : { data: null, error: null });
        return resolve({ data: projected[0], error: null });
      },
    };
    return q;
  };
  return { db: { from } as never, touched };
}

export const IDS = {
  trip: "11111111-1111-4111-8111-111111111111",
  tc: "22222222-2222-4222-8222-222222222222",
  city: "33333333-3333-4333-8333-333333333333",
  day1: "44444444-4444-4444-8444-444444444441",
  day2: "44444444-4444-4444-8444-444444444442",
  stop: "55555555-5555-4555-8555-555555555555",
  place: "66666666-6666-4666-8666-666666666666",
  booking: "77777777-7777-4777-8777-777777777777",
  expense: "88888888-8888-4888-8888-888888888888",
  memory: "99999999-9999-4999-8999-999999999999",
  doc: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

export function fixtures(): Record<string, Row[]> {
  return {
    trips: [{ id: IDS.trip, title: "Russia winter", status: "planning", start_date: "2027-01-10", end_date: "2027-01-20", total_budget: 3000, cover_path: "x" }],
    trip_countries: [{ id: IDS.tc, trip_id: IDS.trip, country_code: "RU", order_index: 0, status: "planned", arrive_date: "2027-01-10", depart_date: "2027-01-20", budget: 2500, notes: "n" }],
    cities: [{ id: IDS.city, trip_country_id: IDS.tc, name: "Moscow", lat: 55.75, lng: 37.62, arrive_date: "2027-01-10", depart_date: "2027-01-15", timezone: "Europe/Moscow", status: "planned", order_index: 0 }],
    itinerary_days: [
      { id: IDS.day1, trip_country_id: IDS.tc, day_number: 1, date: "2027-01-10", city_id: IDS.city, title: null, notes: null },
      { id: IDS.day2, trip_country_id: IDS.tc, day_number: 2, date: "2027-01-11", city_id: IDS.city, title: null, notes: null },
    ],
    itinerary_items: [{ id: IDS.stop, day_id: IDS.day2, title: "Red Square", type: "activity", start_time: "18:30:00", end_time: "19:30:00", place_id: IDS.place, notes: null, done: false, order_index: 0 }],
    places: [{ id: IDS.place, name: "Red Square", city_id: IDS.city, category: "sight", status: "planned", lat: 55.754, lng: 37.62, address: null, opening_hours: "24/7", rating: null, cost_estimate: null, cost_currency: null, notes: null, cover_path: null }],
    // Sensitive columns present in the data: a handler that selected them would leak them.
    bookings: [{ id: IDS.booking, trip_id: IDS.trip, type: "flight", title: "GYD → SVO", status: "booked", start_at: "2027-01-10T08:00", end_at: null, from_label: "GYD", to_label: "SVO", cost: 300, currency: "USD", city_id: null, trip_country_id: IDS.tc, document_id: IDS.doc, confirmation_no: "ABC123" }],
    expenses: [{ id: IDS.expense, trip_id: IDS.trip, trip_country_id: IDS.tc, city_id: IDS.city, date: "2027-01-11", title: "Bolshoi tickets", category: "activities", kind: "planned", amount: 120, currency: "USD", fx_rate: 1, amount_base: 120, payment_method: "card", wallet_id: null, notes: null }],
    packing_items: [{ id: "p1", trip_id: IDS.trip, label: "Gloves", category: "Clothes", packed: false, order_index: 0 }],
    memories: [{ id: IDS.memory, trip_id: IDS.trip, date: "2026-01-11", title: "Snow", body: "It snowed all day. ".repeat(40), mood: null, city_id: IDS.city, place_id: null }],
    languages: [{ code: "ru", name: "Russian", countries: ["RU"] }],
    phrases: [
      { id: "ph1", language: "ru", english: "Thank you", local_text: "Спасибо", transliteration: "spasibo", category: "Politeness", notes: null, favorite: true, source: "manual", verified: true, created_at: "2026-12-01" },
      { id: "ph2", language: "ru", english: "Help!", local_text: "Помогите!", transliteration: "pomogite", category: "Emergency", notes: null, favorite: false, source: "ai", verified: false, created_at: "2026-12-02" },
    ],
    documents: [{ id: IDS.doc, title: "Passport", reference_no: "P1234567", file_path: "docs/p.pdf", expiry_date: "2030-01-01" }],
  };
}
