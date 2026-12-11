"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { cleanupEntityPhotos } from "@/lib/storage";
import { logActivity } from "@/lib/server/activity";
import { countryName } from "@/lib/countries";
import { DUP_KINDS, groupBy, nameSimilarity, pairKey, pairsWithin, placesLookAlike, type DupKind } from "@/lib/duplicates";
import type { ServerSupabase } from "@/lib/supabase/server";
import { deleteTrip } from "@/actions/trips";
import { deleteTripCountry } from "@/actions/countries";
import { deleteCity } from "@/actions/cities";
import { fail, isMissingSchema, MIGRATION_028, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type DupItem = { id: string; label: string; detail: string; href: string };
export type DupPair = { kind: DupKind; a: DupItem; b: DupItem };

type Db = ServerSupabase;

async function dismissedKeys(supabase: Db) {
  const { data, error } = await supabase.from("duplicate_dismissals").select("kind, pair_key");
  if (error && !isMissingSchema(error)) throw new Error(error.message);
  return new Set((data ?? []).map((d) => `${d.kind}:${d.pair_key}`));
}

/** Child counts as "3 countries · 12 expenses", so you can see which copy holds more. */
async function childSummary(supabase: Db, table: "trip_countries" | "cities" | "places" | "expenses" | "memories" | "bookings", col: string, ids: string[]) {
  const out = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 200) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- one column of a fixed table list
    const { data } = await (supabase.from(table) as any).select(col).in(col, ids.slice(i, i + 200));
    for (const r of (data ?? []) as Record<string, string>[]) out.set(r[col], (out.get(r[col]) ?? 0) + 1);
  }
  return out;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Pairs that look like the same thing twice. Sample trips are left out; dismissed pairs stay hidden. */
export async function findDuplicates(): Promise<ActionResult<{ pairs: DupPair[]; migrationNeeded: boolean }>> {
  try {
    const { supabase } = await requireUser();
    let migrationNeeded = false;
    const dismissed = await dismissedKeys(supabase).catch(() => {
      migrationNeeded = true;
      return new Set<string>();
    });
    const d = (kind: DupKind) => new Set([...dismissed].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1)));

    const trips = must(await supabase.from("trips").select("id, title, start_date, end_date, is_sample")).filter((t) => !t.is_sample);
    const tripIds = trips.map((t) => t.id);
    const tripTitle = new Map(trips.map((t) => [t.id, t.title]));
    if (!tripIds.length) return ok({ pairs: [], migrationNeeded });
    const [tcs, expenses, bookings] = await Promise.all([
      supabase.from("trip_countries").select("id, trip_id, country_code, arrive_date, depart_date").in("trip_id", tripIds).then(must),
      supabase.from("expenses").select("id, trip_id, date, amount, currency, title, category").in("trip_id", tripIds).then(must),
      supabase.from("bookings").select("id, trip_id, type, title, start_at, confirmation_no").in("trip_id", tripIds).then(must),
    ]);
    const tcIds = tcs.map((c) => c.id);
    const cities = tcIds.length ? must(await supabase.from("cities").select("id, trip_country_id, name").in("trip_country_id", tcIds)) : [];
    const cityIds = cities.map((c) => c.id);
    const places = cityIds.length ? must(await supabase.from("places").select("id, city_id, name, lat, lng, category").in("city_id", cityIds)) : [];
    const tcOf = new Map(tcs.map((c) => [c.id, c]));
    const cityOf = new Map(cities.map((c) => [c.id, c]));

    const [tcPerTrip, expPerTrip, cityPerTc, placePerCity] = await Promise.all([
      childSummary(supabase, "trip_countries", "trip_id", tripIds),
      childSummary(supabase, "expenses", "trip_id", tripIds),
      childSummary(supabase, "cities", "trip_country_id", tcIds),
      childSummary(supabase, "places", "city_id", cityIds),
    ]);

    const pairs: DupPair[] = [];
    const add = <T extends { id: string }>(kind: DupKind, list: [T, T][], item: (x: T) => DupItem) => list.forEach(([a, b]) => pairs.push({ kind, a: item(a), b: item(b) }));

    add("trip", pairsWithin(new Map([["all", trips]]), (a, b) => nameSimilarity(a.title, b.title) >= 0.85, d("trip")), (t) => ({
      id: t.id,
      label: t.title,
      detail: [t.start_date ? `${t.start_date}${t.end_date ? ` → ${t.end_date}` : ""}` : "No dates", plural(tcPerTrip.get(t.id) ?? 0, "country", "countries"), plural(expPerTrip.get(t.id) ?? 0, "expense", "expenses")].join(" · "),
      href: `/trips/${t.id}`,
    }));
    add("country", pairsWithin(groupBy(tcs, (c) => `${c.trip_id}|${c.country_code.trim()}`), () => true, d("country")), (c) => ({
      id: c.id,
      label: countryName(c.country_code.trim()),
      detail: [tripTitle.get(c.trip_id), c.arrive_date ?? "No dates", plural(cityPerTc.get(c.id) ?? 0, "city", "cities")].filter(Boolean).join(" · "),
      href: `/countries/${c.id}`,
    }));
    add("city", pairsWithin(groupBy(cities, (c) => c.trip_country_id), (a, b) => nameSimilarity(a.name, b.name) >= 0.85, d("city")), (c) => {
      const tc = tcOf.get(c.trip_country_id);
      return { id: c.id, label: c.name, detail: [tc ? countryName(tc.country_code.trim()) : null, tc ? tripTitle.get(tc.trip_id) : null, plural(placePerCity.get(c.id) ?? 0, "place", "places")].filter(Boolean).join(" · "), href: `/cities/${c.id}` };
    });
    add("place", pairsWithin(groupBy(places, (p) => p.city_id), (a, b) => placesLookAlike(a, b), d("place")), (p) => ({
      id: p.id,
      label: p.name,
      detail: [cityOf.get(p.city_id)?.name, p.category, p.lat !== null && p.lng !== null ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : "No location"].filter(Boolean).join(" · "),
      href: `/cities/${p.city_id}`,
    }));
    add("booking", pairsWithin(groupBy(bookings, (b) => `${b.trip_id}|${b.type}`), (a, b) => (a.start_at ?? "").slice(0, 10) === (b.start_at ?? "").slice(0, 10) && (Boolean(a.confirmation_no) && a.confirmation_no === b.confirmation_no ? true : nameSimilarity(a.title, b.title) >= 0.8), d("booking")), (b) => ({
      id: b.id,
      label: b.title,
      detail: [tripTitle.get(b.trip_id), b.type, b.start_at?.slice(0, 16).replace("T", " ") ?? "No date", b.confirmation_no ? `Ref ${b.confirmation_no}` : null].filter(Boolean).join(" · "),
      href: `/bookings`,
    }));
    add("expense", pairsWithin(groupBy(expenses, (e) => `${e.trip_id}|${e.date}|${e.currency}`), (a, b) => Number(a.amount) === Number(b.amount) && (!foldEmpty(a.title, b.title) ? nameSimilarity(a.title, b.title) >= 0.6 : true), d("expense")), (e) => ({
      id: e.id,
      label: e.title || e.category,
      detail: [tripTitle.get(e.trip_id), e.date, `${e.amount} ${e.currency}`, e.category].filter(Boolean).join(" · "),
      href: `/budget`,
    }));
    return ok({ pairs, migrationNeeded });
  } catch (e) {
    return fail(e);
  }
}

const foldEmpty = (a: string | null, b: string | null) => !a?.trim() && !b?.trim();

const pairInput = z.object({ kind: z.enum(DUP_KINDS), a: z.uuid(), b: z.uuid() });

/** "Not a duplicate": the pair is hidden from now on. */
export async function dismissDuplicate(kind: DupKind, a: string, b: string, undo = false): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const p = pairInput.parse({ kind, a, b });
    const key = pairKey(p.a, p.b);
    const res = undo ? await supabase.from("duplicate_dismissals").delete().eq("kind", p.kind).eq("pair_key", key) : await supabase.from("duplicate_dismissals").upsert({ kind: p.kind, pair_key: key }, { onConflict: "user_id,kind,pair_key" });
    if (res.error) throw isMissingSchema(res.error) ? new Error(MIGRATION_028()) : new Error(res.error.message);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** What points at each kind, so a merge can move it to the copy that stays. */
const MOVES: Record<DupKind, { table: string; col: string }[]> = {
  trip: [
    { table: "trip_countries", col: "trip_id" },
    { table: "expenses", col: "trip_id" },
    { table: "memories", col: "trip_id" },
    { table: "bookings", col: "trip_id" },
    { table: "documents", col: "trip_id" },
    { table: "packing_items", col: "trip_id" },
    { table: "packing_bags", col: "trip_id" },
    { table: "cash_wallets", col: "trip_id" },
    { table: "date_shifts", col: "trip_id" },
    { table: "memory_prompt_skips", col: "trip_id" },
  ],
  country: [
    { table: "cities", col: "trip_country_id" },
    { table: "itinerary_days", col: "trip_country_id" },
    { table: "expenses", col: "trip_country_id" },
    { table: "memories", col: "trip_country_id" },
    { table: "bookings", col: "trip_country_id" },
    { table: "documents", col: "trip_country_id" },
  ],
  city: [
    { table: "places", col: "city_id" },
    { table: "itinerary_days", col: "city_id" },
    { table: "expenses", col: "city_id" },
    { table: "memories", col: "city_id" },
    { table: "bookings", col: "city_id" },
    { table: "bookings", col: "from_city" },
  ],
  place: [
    { table: "itinerary_items", col: "place_id" },
    { table: "memories", col: "place_id" },
    { table: "bookings", col: "place_id" },
  ],
  booking: [
    { table: "expenses", col: "booking_id" },
    { table: "itinerary_items", col: "booking_id" },
    { table: "packing_items", col: "booking_id" },
    { table: "packing_bags", col: "booking_id" },
  ],
  expense: [
    { table: "cash_transactions", col: "expense_id" },
    { table: "entry_requirements", col: "expense_id" },
  ],
};
const TABLE: Record<DupKind, string> = { trip: "trips", country: "trip_countries", city: "cities", place: "places", booking: "bookings", expense: "expenses" };

/**
 * Merge: everything that belongs to `drop` moves to `keep` (countries, cities, places, stops, expenses,
 * memories, bookings, photos…), then `drop` is deleted. Stops before deleting if anything can't move.
 */
export async function mergeDuplicate(kind: DupKind, keep: string, drop: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const p = pairInput.parse({ kind, a: keep, b: drop });
    if (p.a === p.b) throw new Error(tr("errors.server.duplicates.pickTwoDifferentItems"));
    // Both must be mine: RLS only returns my rows.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixed table names
    const both = must(await (supabase.from(TABLE[p.kind] as any) as any).select("id").in("id", [p.a, p.b])) as { id: string }[];
    if (both.length !== 2) throw new Error(tr("errors.server.duplicates.oneOfTheTwoIs"));
    for (const m of MOVES[p.kind]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixed table names
      const { error } = await (supabase.from(m.table as any) as any).update({ [m.col]: p.a }).eq(m.col, p.b);
      if (error && !isMissingSchema(error)) throw new Error(tr("errors.server.duplicates.couldnTMoveNothingWas", { table: m.table.replace(/_/g, " "), message: error.message }));
    }
    if (p.kind === "booking") {
      const links = must(await supabase.from("booking_documents").select("document_id").eq("booking_id", p.b));
      if (links.length) await supabase.from("booking_documents").upsert(links.map((l) => ({ booking_id: p.a, document_id: l.document_id })), { onConflict: "booking_id,document_id", ignoreDuplicates: true });
      await supabase.from("booking_documents").delete().eq("booking_id", p.b);
    }
    await supabase.from("photos").update({ entity_id: p.a }).eq("entity_id", p.b);
    await supabase.from("shares").delete().eq("target_id", p.b);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixed table names
    must(await (supabase.from(TABLE[p.kind] as any) as any).delete().eq("id", p.b));
    await logActivity(supabase, user.id, { category: "cleanup", action: `Merged a duplicate ${p.kind}`, detail: null });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Delete one copy of a pair, with its own photos. Children of a trip, country or city go with it. */
export async function deleteDuplicate(kind: DupKind, id: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const k = z.enum(DUP_KINDS).parse(kind);
    const target = z.uuid().parse(id);
    if (k === "trip") {
      const r = await deleteTrip(target);
      if (!r.ok) throw new Error(r.error);
    } else if (k === "country") {
      const r = await deleteTripCountry(target);
      if (!r.ok) throw new Error(r.error);
    } else if (k === "city") {
      const r = await deleteCity(target);
      if (!r.ok) throw new Error(r.error);
    } else {
      await cleanupEntityPhotos(supabase, [target]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixed table names
      must(await (supabase.from(TABLE[k] as any) as any).delete().eq("id", target));
    }
    await logActivity(supabase, user.id, { category: "cleanup", action: `Deleted a duplicate ${k}`, detail: null });
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
